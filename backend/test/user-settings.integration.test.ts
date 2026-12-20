import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import type express from 'express';
import { Client, Pool } from 'pg';

import { migrate, readMigrations } from '../src/standard/migrations.js';
import { withApi } from './helpers.js';

const url = process.env['TEST_DATABASE_URL'];
const SCHEMA = 'test_user_settings';

// The sign-in stand-in: the test names the user in a header.
const asHeader: express.RequestHandler = (req, _res, next) => {
  const id = req.headers['x-test-user'];
  (req as { user?: unknown }).user = { id: typeof id === 'string' ? id : 'nobody' };
  next();
};
const as = (id: string) => ({ 'x-test-user': id });

// #1327. Needs a test DB; skipped without it. All migrations run in a schema of their own.
test(
  'per-user settings: defaults first, each user keeps their own, a bad value is refused',
  { skip: !url },
  async (t) => {
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
    await admin.query(`CREATE SCHEMA ${SCHEMA}`);
    await admin.query(`SET search_path TO ${SCHEMA}, public`);
    const dir = fileURLToPath(new URL('../../database/migrations/', import.meta.url));
    await migrate(admin, await readMigrations(dir), 1_327_900);
    const pool = new Pool({ connectionString: url, options: `-c search_path=${SCHEMA},public` });
    t.after(async () => {
      await pool.end();
      await admin.query(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE`);
      await admin.end();
    });
    await withApi(
      pool,
      async (call) => {
        const first = await call('/api/settings', { method: 'GET', headers: as('user-a') });
        assert.equal(first.status, 200);
        assert.deepEqual(first.data, {
          settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
          saved: false,
        });

        const body = { timeZone: 'America/New_York', weightUnit: 'lb', currency: 'USD' };
        const saved = await call('/api/settings', {
          method: 'PUT',
          headers: as('user-a'),
          body,
        });
        assert.deepEqual(saved.data, { settings: body, saved: true });

        const again = await call('/api/settings', { method: 'GET', headers: as('user-a') });
        assert.deepEqual(again.data, { settings: body, saved: true });
        const other = await call('/api/settings', { method: 'GET', headers: as('user-b') });
        assert.equal(other.data['saved'], false, 'user B has saved nothing');

        const bad = await call('/api/settings', {
          method: 'PUT',
          headers: as('user-b'),
          body: { ...body, timeZone: 'Mars/Base' },
        });
        assert.equal(bad.status, 400);
      },
      { auth: asHeader, access: { ownerUserId: 'owner', isolated: true } },
    );
  },
);
