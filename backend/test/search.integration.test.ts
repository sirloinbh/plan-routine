import assert from 'node:assert/strict';
import { test } from 'node:test';

import { url, withClient } from './db-helpers.js';
import { withApi } from './helpers.js';

type Result = { title: string; href: string; kind: string; snippet: string };

// #375: the search against the real tables. Skipped (not passed) without TEST_DATABASE_URL.
test(
  'a word from a saved routine and mandalart finds it; % matches literally',
  {
    skip: !url,
    timeout: 30_000,
  },
  () =>
    withClient(async (client, pool) => {
      const tag = 'zq375';
      const routine = await client.query<{ id: string }>(
        "INSERT INTO routines (name, cadence, category) VALUES ($1, 'daily', 'study') RETURNING id",
        [`${tag} reading`],
      );
      const mandalart = await client.query<{ id: string }>(
        'INSERT INTO mandalarts (title) VALUES ($1) RETURNING id',
        [`${tag} map`],
      );
      try {
        await withApi(pool, async (call) => {
          const found = (await call(`/api/search?q=${tag.toUpperCase()}`)).data.results as Result[];
          assert.deepEqual(found.map((r) => r.href).sort(), [
            `/mandalarts/${mandalart.rows[0]?.id}`,
            '/routines',
          ]);
          assert.equal(found.find((r) => r.href === '/routines')?.snippet, 'Routine · daily');
          const both = (await call(`/api/search?q=${tag}%20reading`)).data.results as Result[];
          assert.deepEqual(
            both.map((r) => r.title),
            [`${tag} reading`],
          );
          assert.deepEqual((await call('/api/search?q=%25')).data.results, []);
        });
      } finally {
        await client.query('DELETE FROM routines WHERE id = $1', [routine.rows[0]?.id]);
        await client.query('DELETE FROM mandalarts WHERE id = $1', [mandalart.rows[0]?.id]);
      }
    }),
);
