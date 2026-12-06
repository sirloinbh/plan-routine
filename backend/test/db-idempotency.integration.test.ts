import assert from 'node:assert/strict';
import { test } from 'node:test';

import { purgeExpiredKeys } from '../src/standard/idempotency.js';
import { url, withClient } from './db-helpers.js';
import { withApi } from './helpers.js';
import { must } from './must.js';

// One Idempotency-Key, one record (#405): a repeated create answers with the first result for every create route.
const creates: { path: string; table: string; column: string; body: (n: string) => unknown }[] = [
  {
    path: '/api/routines',
    table: 'routines',
    column: 'name',
    body: (n) => ({ name: n, cadence: 'daily', category: 'wake' }),
  },
  { path: '/api/goals', table: 'plans', column: 'title', body: (n) => ({ title: n }) },
  {
    path: '/api/plans',
    table: 'plans',
    column: 'title',
    body: (n) => ({ horizon: 'week', title: n }),
  },
  { path: '/api/mandalarts', table: 'mandalarts', column: 'title', body: (n) => ({ title: n }) },
  {
    path: '/api/project-links',
    table: 'project_links',
    column: 'name',
    body: (n) => ({ name: n, url: 'https://idem.example' }),
  },
];

for (const create of creates) {
  test(
    `POST ${create.path} twice with one key adds one row and replays the first answer`,
    { skip: !url, timeout: 30_000 },
    () =>
      withClient(async (client, pool) => {
        const name = `Idem ${create.path.slice(5)} ${Date.now()}`;
        const key = crypto.randomUUID();
        const count = async () =>
          Number(
            must(
              (
                await client.query<{ n: string }>(
                  `SELECT count(*) AS n FROM ${create.table} WHERE ${create.column} = $1`,
                  [name],
                )
              ).rows[0],
            ).n,
          );
        try {
          await withApi(pool, async (call) => {
            const request = {
              method: 'POST',
              body: create.body(name),
              headers: { 'Idempotency-Key': key },
            };
            const first = await call(create.path, request);
            assert.equal(first.status, 201);
            const second = await call(create.path, request);
            assert.equal(second.status, 201);
            assert.deepEqual(second.data, first.data);
            assert.equal(second.headers.get('Idempotent-Replay'), 'true');
            assert.equal(await count(), 1);
            // The same key with another body is refused and adds nothing.
            const other = await call(create.path, { ...request, body: create.body(`${name} x`) });
            assert.equal(other.status, 422);
            assert.equal(await count(), 1);
          });
        } finally {
          await client.query(`DELETE FROM ${create.table} WHERE ${create.column} LIKE $1`, [
            `${name}%`,
          ]);
          await client.query('DELETE FROM idempotency_keys WHERE key = $1', [key]);
        }
      }),
  );
}

// #1471 The purge deletes expired answers and keeps the live ones.
test('purgeExpiredKeys deletes the expired answers and keeps the others', { skip: !url }, () =>
  withClient(async (client) => {
    const mark = `purge-test-${Date.now()}`;
    try {
      await client.query(
        `INSERT INTO idempotency_keys (user_id, scope, key, request_hash, status, body, expires_at)
         VALUES ('u', 'POST /x', $1, 'h', 201, '{}', now() - interval '1 hour'),
                ('u', 'POST /x', $2, 'h', 201, '{}', now() + interval '1 hour')`,
        [`${mark}-old`, `${mark}-new`],
      );
      await purgeExpiredKeys(client);
      const { rows } = await client.query<{ key: string }>(
        'SELECT key FROM idempotency_keys WHERE key LIKE $1',
        [`${mark}%`],
      );
      assert.deepEqual(
        rows.map((row) => row.key),
        [`${mark}-new`],
      );
    } finally {
      await client.query('DELETE FROM idempotency_keys WHERE key LIKE $1', [`${mark}%`]);
    }
  }),
);
