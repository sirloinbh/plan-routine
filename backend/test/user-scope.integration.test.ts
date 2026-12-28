import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import type express from 'express';
import { Client, Pool } from 'pg';

import { migrate, readMigrations } from '../src/standard/migrations.js';
import { dbIsolated } from '../src/user-scope.js';
import { withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const SCHEMA = 'test_user_scope';

// The sign-in stand-in: the test names the user in a header.
const asHeader: express.RequestHandler = (req, _res, next) => {
  const id = req.headers['x-test-user'];
  (req as { user?: unknown }).user = { id: typeof id === 'string' ? id : 'nobody' };
  next();
};
const as = (id: string) => ({ 'x-test-user': id });

// A new table must either hold user data (user_id and a forced policy) or be listed here as shared on purpose.
const sharedTables = new Set([
  'schema_migrations',
  'idempotency_keys',
  'goal_settings',
  'goal_metrics',
  'level_plans',
  'level_results',
  'plan_revisions',
  'sub_goals',
  'goal_links',
]);

// All migrations in a schema of their own, so other test files cannot touch these rows.
async function scratchSchema(t: { after: (fn: () => Promise<void>) => void }) {
  const admin = new Client({ connectionString: url });
  await admin.connect();
  await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
  await admin.query(`CREATE SCHEMA ${SCHEMA}`);
  await admin.query(`SET search_path TO ${SCHEMA}, public`);
  const dir = fileURLToPath(new URL('../../database/migrations/', import.meta.url));
  await migrate(admin, await readMigrations(dir), 399_900);
  const cleanups: (() => Promise<void>)[] = [];
  t.after(async () => {
    for (const cleanup of cleanups) await cleanup();
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.end();
  });
  return Object.assign(admin, { cleanups });
}

// #399, project-standards#1321 and #1631: with the database role that row-level security applies to, one user
// cannot read, change, export or restore over another user's rows. Needs a test DB where this role may create roles.
test(
  'one user cannot reach another user’s rows, and a non-owner is refused while the role skips row-level security',
  { skip: !url },
  async (t) => {
    const admin = await scratchSchema(t);
    const role = `ul_${process.pid}`;
    await admin.query(`DROP OWNED BY ${role}`).catch(() => undefined);
    await admin.query(`DROP ROLE IF EXISTS ${role}`);
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'pw' NOSUPERUSER NOBYPASSRLS`);
    await admin.query(`GRANT USAGE ON SCHEMA ${SCHEMA}, public TO ${role}`);
    await admin.query(`GRANT ALL ON ALL TABLES IN SCHEMA ${SCHEMA} TO ${role}`);
    await admin.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${SCHEMA} TO ${role}`);
    const options = `-c search_path=${SCHEMA},public`;
    const roleUrl = new URL(url ?? '');
    roleUrl.username = role;
    roleUrl.password = 'pw';
    const rolePool = new Pool({ connectionString: roleUrl.toString(), options });
    const ownerPool = new Pool({ connectionString: url, options });
    admin.cleanups.push(async () => {
      await rolePool.end();
      await ownerPool.end();
      await admin.query(`DROP OWNED BY ${role}`);
      await admin.query(`DROP ROLE ${role}`);
    });

    assert.equal(await dbIsolated(rolePool as Pool), true);
    assert.equal(await dbIsolated(ownerPool as Pool), false);

    // Isolated database: every user is let in and sees only their own rows.
    const access = { ownerUserId: 'owner', isolated: true };
    await withApi(
      rolePool,
      async (call) => {
        const created = await call('/api/routines', {
          method: 'POST',
          headers: as('user-a'),
          body: { name: 'A only', cadence: 'daily', category: 'wake' },
        });
        assert.equal(created.status, 201, JSON.stringify(created.data));
        const id = (created.data['routine'] as { id: number }).id;

        const listB = await call('/api/routines', { method: 'GET', headers: as('user-b') });
        assert.equal(JSON.stringify(listB.data).includes('A only'), false, 'B sees nothing of A');
        const archived = await call(`/api/routines/${String(id)}/archive`, {
          method: 'POST',
          headers: as('user-b'),
        });
        assert.equal(archived.status, 404, 'user B cannot archive user A’s routine');
        const listA = await call('/api/routines', { method: 'GET', headers: as('user-a') });
        assert.equal(JSON.stringify(listA.data).includes('A only'), true);

        // The first routine is the first use of the app: each user gets their own anchor date.
        const anchors = await admin.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM ${SCHEMA}.app_settings WHERE key LIKE '%anchor%'`,
        );
        assert.ok((anchors.rows[0]?.n ?? 0) >= 1);

        // The whole-database backup and restore read and replace every table: the owner's alone.
        for (const [method, path] of [
          ['GET', '/api/export'],
          ['POST', '/api/export'],
          ['POST', '/api/export/import'],
        ] as const) {
          const refused = await call(path, {
            method,
            headers: as('user-b'),
            ...(method === 'POST' ? { body: {} } : {}),
          });
          assert.equal(refused.status, 403, `${method} ${path} is closed to other users`);
        }
        const csv = await call('/api/export/checks.csv', { method: 'GET', headers: as('user-b') });
        assert.equal(csv.status, 200, 'the user’s own CSV export is open');

        for (const path of ['/api/LEVEL', '/api/Level/setup', '/api/EXPORT']) {
          assert.equal(
            (await call(path, { method: 'GET', headers: as('user-b') })).status,
            403,
            path,
          );
        }
        const level = await call('/api/level', { method: 'GET', headers: as('user-b') });
        assert.equal(level.status, 403, 'the single-owner Level module is closed to other users');
      },
      { auth: asHeader, access },
    );

    // A role that skips row-level security: only the owner is let in.
    await withApi(
      ownerPool,
      async (call) => {
        assert.equal(
          (await call('/api/routines', { method: 'GET', headers: as('user-b') })).status,
          403,
        );
        assert.equal(
          (await call('/api/routines', { method: 'GET', headers: as('owner') })).status,
          200,
        );
      },
      { auth: asHeader, access: { ownerUserId: 'owner', isolated: false } },
    );
  },
);

test(
  'every table is either shared on purpose or scoped to a user with a forced policy',
  { skip: !url },
  async (t) => {
    const admin = await scratchSchema(t);
    const { rows } = await admin.query<{
      table: string;
      scoped: boolean;
      forced: boolean;
      policy: boolean;
    }>(
      `SELECT c.relname AS table,
            EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attname = 'user_id' AND NOT a.attisdropped) AS scoped,
            c.relforcerowsecurity AS forced,
            EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = c.oid) AS policy
       FROM pg_class c WHERE c.relkind = 'r' AND c.relnamespace = $1::regnamespace`,
      [SCHEMA],
    );
    const problems = rows.flatMap((row) =>
      sharedTables.has(row.table) || (row.scoped && row.forced && row.policy)
        ? []
        : [
            `${row.table}: no user_id, forced row-level security and policy (add it to 027 or to sharedTables)`,
          ],
    );
    assert.deepEqual(problems, []);
  },
);

test('without OWNER_USER_ID the API refuses to start on a role that skips row-level security', async () => {
  const { accessFromEnv } = await import('../src/user-scope.js');
  const pool = (isolated: boolean) => ({ query: async () => ({ rows: [{ isolated }] }) });
  await assert.rejects(accessFromEnv(pool(false) as never, {}), /OWNER_USER_ID is required/);
  assert.deepEqual(await accessFromEnv(pool(false) as never, { OWNER_USER_ID: 'owner' }), {
    ownerUserId: 'owner',
    isolated: false,
  });
  assert.deepEqual(await accessFromEnv(pool(true) as never, {}), {
    ownerUserId: undefined,
    isolated: true,
  });
});
