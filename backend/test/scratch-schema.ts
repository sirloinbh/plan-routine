import { fileURLToPath } from 'node:url';

import type express from 'express';
import { Client, Pool } from 'pg';

import { migrate, readMigrations } from '../src/standard/migrations.js';

const url = process.env['TEST_DATABASE_URL'];

// The sign-in stand-in: the test names the user in a header.
export const asHeader: express.RequestHandler = (req, _res, next) => {
  const id = req.headers['x-test-user'];
  (req as { user?: unknown }).user = { id: typeof id === 'string' ? id : 'nobody' };
  next();
};
export const as = (id: string) => ({ 'x-test-user': id });

type Admin = Client & { cleanups: (() => Promise<void>)[] };

/** All migrations in a schema of their own, so other test files cannot touch these rows. */
export async function scratchSchema(
  t: { after: (fn: () => Promise<void>) => void },
  schema: string,
): Promise<Admin> {
  const admin = new Client({ connectionString: url });
  await admin.connect();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.query(`CREATE SCHEMA ${schema}`);
  await admin.query(`SET search_path TO ${schema}, public`);
  const dir = fileURLToPath(new URL('../../database/migrations/', import.meta.url));
  await migrate(admin, await readMigrations(dir), 399_900);
  const cleanups: (() => Promise<void>)[] = [];
  t.after(async () => {
    for (const cleanup of cleanups) await cleanup();
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
  });
  return Object.assign(admin, { cleanups });
}

/**
 * Two pools on the scratch schema: `rolePool` connects as a new role that row-level security applies to, `ownerPool`
 * as the test user, which skips it. Needs a test DB where this role may create roles.
 */
export async function twoPools(admin: Admin, schema: string) {
  const role = `ul_${process.pid}`;
  await admin.query(`DROP OWNED BY ${role}`).catch(() => undefined);
  await admin.query(`DROP ROLE IF EXISTS ${role}`);
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD 'pw' NOSUPERUSER NOBYPASSRLS`);
  await admin.query(`GRANT USAGE ON SCHEMA ${schema}, public TO ${role}`);
  await admin.query(`GRANT ALL ON ALL TABLES IN SCHEMA ${schema} TO ${role}`);
  await admin.query(`GRANT ALL ON ALL SEQUENCES IN SCHEMA ${schema} TO ${role}`);
  const options = `-c search_path=${schema},public`;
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
  return { rolePool, ownerPool };
}
