import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import type express from 'express';
import { Client, Pool } from 'pg';

import { migrate, readMigrations } from '../src/standard/migrations.js';
import { withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const SCHEMA = 'test_user_scope_routes';
const SECRET = 'a-secret-of-user-a';
const DAY = '2026-10-22';

const asHeader: express.RequestHandler = (req, _res, next) => {
  const id = req.headers['x-test-user'];
  (req as { user?: unknown }).user = { id: typeof id === 'string' ? id : 'nobody' };
  next();
};
const as = (id: string) => ({ 'x-test-user': id });

// #399 stage 3, project-standards#1321: two users, every route. User A writes through each family of routes; user B
// (a real non-superuser role, so row-level security applies) cannot read, change or delete any of it, and the lists
// of B never contain a word of A's.
test(
  'user B cannot reach user A’s data through any route',
  { skip: !url, timeout: 60_000 },
  async (t) => {
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.query(`CREATE SCHEMA ${SCHEMA}`);
    await admin.query(`SET search_path TO ${SCHEMA}, public`);
    const dir = fileURLToPath(new URL('../../database/migrations/', import.meta.url));
    await migrate(admin, await readMigrations(dir), 399_901);
    const role = `ur_${process.pid}`;
    await admin.query(`DROP OWNED BY ${role}`).catch(() => undefined);
    await admin.query(`DROP ROLE IF EXISTS ${role}`);
    await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'pw' NOSUPERUSER NOBYPASSRLS`);
    await admin.query(`GRANT USAGE ON SCHEMA ${SCHEMA}, public TO ${role}`);
    await admin.query(`GRANT ALL ON ALL TABLES IN SCHEMA ${SCHEMA} TO ${role}`);
    await admin.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${SCHEMA} TO ${role}`);
    const roleUrl = new URL(url ?? '');
    roleUrl.username = role;
    roleUrl.password = 'pw';
    const pool = new Pool({
      connectionString: roleUrl.toString(),
      options: `-c search_path=${SCHEMA},public`,
    });
    t.after(async () => {
      await pool.end();
      await admin.query(`DROP OWNED BY ${role}`);
      await admin.query(`DROP ROLE ${role}`);
      await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
      await admin.end();
    });

    const subscription = {
      endpoint: 'https://fcm.googleapis.com/user-a',
      keys: { p256dh: 'BPublic_key-1', auth: 'auth_key-2' },
    };
    await withApi(
      pool,
      async (call) => {
        const a = (path: string, method = 'GET', body?: unknown) =>
          call(path, { method, headers: as('user-a'), ...(body === undefined ? {} : { body }) });
        const b = (path: string, method = 'GET', body?: unknown) =>
          call(path, { method, headers: as('user-b'), ...(body === undefined ? {} : { body }) });
        const id = (data: Record<string, unknown>, key: string) => (data[key] as { id: number }).id;

        // User A's data, one piece per family of routes.
        const routine = await a('/api/routines', 'POST', {
          name: SECRET,
          cadence: 'daily',
          category: 'wake',
        });
        assert.equal(routine.status, 201, JSON.stringify(routine.data));
        const routineId = id(routine.data, 'routine');
        const second = await a('/api/routines', 'POST', {
          name: `${SECRET} two`,
          cadence: 'daily',
          category: 'wake',
        });
        const secondId = id(second.data, 'routine');
        assert.equal(
          (await a(`/api/routines/${String(routineId)}/checks/${DAY}`, 'PUT')).status,
          200,
        );
        assert.equal(
          (await a(`/api/routines/${String(secondId)}/skips/${DAY}`, 'PUT')).status,
          200,
        );
        assert.equal(
          (await a(`/api/diary/${DAY}`, 'PUT', { body: SECRET, goodNote: SECRET })).status,
          200,
        );
        const plan = await a('/api/plans', 'POST', {
          horizon: 'week',
          title: SECRET,
          periodStart: DAY,
        });
        assert.equal(plan.status, 201, JSON.stringify(plan.data));
        const planId = id(plan.data, 'plan');
        const goal = await a('/api/goals', 'POST', { title: SECRET });
        assert.equal(goal.status, 201, JSON.stringify(goal.data));
        const goalId = id(goal.data, 'goal');
        const grid = await a('/api/mandalarts', 'POST', { title: SECRET });
        assert.equal(grid.status, 201, JSON.stringify(grid.data));
        const gridId = id(grid.data, 'mandalart');
        const link = await a('/api/project-links', 'POST', {
          name: SECRET,
          url: 'https://secret.example',
        });
        assert.equal(link.status, 201, JSON.stringify(link.data));
        const linkId = id(link.data, 'project');
        assert.equal(
          (await a('/api/weekly-review/2026-10-11', 'PUT', { wentWell: SECRET })).status,
          200,
        );
        assert.equal(
          (await a('/api/push/settings', 'PUT', { reminderOn: true, reminderTime: '20:15' }))
            .status,
          200,
        );

        // Every read of user B shows nothing of A's.
        const reads = [
          '/api/routines',
          '/api/routines?archived=true',
          `/api/checklist?date=${DAY}`,
          `/api/records?from=2026-10-01&to=2026-10-31`,
          `/api/records/${DAY}`,
          '/api/diary',
          `/api/diary?date=${DAY}`,
          '/api/plans?horizon=week',
          '/api/goals',
          '/api/mandalarts',
          `/api/mandalarts/${String(gridId)}`,
          '/api/project-links',
          '/api/weekly-review',
          '/api/weekly-review?week=2026-10-11',
          '/api/stats',
          '/api/mood-stats',
          `/api/search?q=${SECRET}`,
          '/api/export/checks.csv',
          '/api/export/diary.csv',
          '/api/push/settings',
        ];
        for (const path of reads) {
          const { status, data, text } = await b(path);
          const seen = JSON.stringify(data) + text;
          assert.equal(seen.includes(SECRET), false, `GET ${path} shows A’s data to B`);
          assert.ok(
            status === 200 || status === 404 || status === 400,
            `GET ${path}: ${String(status)}`,
          );
        }
        assert.equal((await b(`/api/mandalarts/${String(gridId)}`)).status, 404);
        assert.equal(
          (await b('/api/push/settings')).data['reminderOn'],
          false,
          'B has no reminder',
        );
        assert.equal((await a('/api/push/settings')).data['reminderTime'], '20:15');

        // Every change B tries on A's ids is refused as "not found".
        const r = String(routineId);
        const refused: [string, string, unknown?][] = [
          ['PATCH', `/api/routines/${r}`, { name: 'taken' }],
          ['POST', `/api/routines/${r}/move`, { direction: 'down' }],
          ['PUT', `/api/routines/${r}/schedule`, { cadence: 'weekly' }],
          ['PUT', `/api/routines/${r}/amount`, { unit: 'min' }],
          ['PUT', `/api/routines/${r}/project-link`, { projectLinkId: linkId }],
          ['POST', `/api/routines/${r}/archive`],
          ['POST', `/api/routines/${r}/restore`],
          ['PUT', `/api/routines/${r}/checks/${DAY}`],
          ['DELETE', `/api/routines/${r}/checks/${DAY}`],
          ['PUT', `/api/routines/${r}/skips/${DAY}`],
          ['DELETE', `/api/routines/${String(secondId)}/skips/${DAY}`],
          ['PATCH', `/api/plans/${String(planId)}`, { title: 'taken' }],
          ['DELETE', `/api/plans/${String(planId)}`],
          ['PATCH', `/api/goals/${String(goalId)}`, { title: 'taken' }],
          ['PUT', `/api/goals/${String(goalId)}/routines`, { routineIds: [routineId] }],
          ['DELETE', `/api/goals/${String(goalId)}`],
          ['PATCH', `/api/mandalarts/${String(gridId)}`, { title: 'taken' }],
          ['DELETE', `/api/mandalarts/${String(gridId)}`],
          ['DELETE', `/api/project-links/${String(linkId)}`],
        ];
        for (const [method, path, body] of refused) {
          const { status } = await b(path, method, body);
          assert.equal(
            status,
            404,
            `${method} ${path} must not reach A’s row (got ${String(status)})`,
          );
        }

        // B's own writes do not touch A's: same keys, other user.
        assert.equal((await b(`/api/diary/${DAY}`, 'PUT', { body: 'B day' })).status, 200);
        assert.equal(
          (await b('/api/push/settings', 'PUT', { reminderOn: false, reminderTime: '07:00' }))
            .status,
          200,
        );
        assert.equal(
          (await b('/api/project-links', 'POST', { name: SECRET, url: 'https://b.example' }))
            .status,
          201,
          'the same project name is allowed for another user',
        );
        assert.equal(
          (await b('/api/weekly-review/2026-10-11', 'PUT', { wentWell: 'B' })).status,
          200,
        );

        // A still has every piece.
        const diary = await a(`/api/diary?date=${DAY}`);
        assert.equal(JSON.stringify(diary.data).includes(SECRET), true);
        assert.equal((await a('/api/push/settings')).data['reminderTime'], '20:15');
        assert.equal(JSON.stringify((await a('/api/routines')).data).includes(SECRET), true);
        assert.equal(
          JSON.stringify((await a('/api/plans?horizon=week')).data).includes(SECRET),
          true,
        );
        assert.equal(JSON.stringify((await a('/api/goals')).data).includes(SECRET), true);
        assert.equal((await a(`/api/mandalarts/${String(gridId)}`)).status, 200);
        assert.equal(JSON.stringify((await a('/api/project-links')).data).includes(SECRET), true);
        const reviews = await a('/api/weekly-review?week=2026-10-11');
        assert.equal(JSON.stringify(reviews.data).includes(SECRET), true);
        const checks = await a('/api/export/checks.csv');
        assert.equal(checks.text.includes(SECRET), true);

        // A device is its user's own: B neither counts it nor removes it.
        const device = await a('/api/push/subscription', 'PUT', subscription);
        assert.equal(device.status, 200, JSON.stringify(device.data));
        assert.equal((await b('/api/push/settings')).data['subscriptionCount'], 0);
        await b('/api/push/subscription', 'DELETE', { endpoint: subscription.endpoint });
        assert.equal((await a('/api/push/settings')).data['subscriptionCount'], 1);
      },
      {
        auth: asHeader,
        access: { ownerUserId: 'owner', isolated: true },
        today: () => DAY,
        vapid: {
          publicKey: 'public-key',
          privateKey: 'private-key',
          subject: 'mailto:me@example.com',
        },
      },
    );
  },
);
