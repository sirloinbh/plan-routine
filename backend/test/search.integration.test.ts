import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { url, withClient } from './db-helpers.js';
import { withApi } from './helpers.js';

// The tables the search reads; every migration re-runs safely (other tests do the same).
const migrations = [
  '002_routines.sql',
  '003_diary.sql',
  '014_plans.sql',
  '015_mandalarts.sql',
  '016_goals_on_plans.sql',
].map((name) => new URL(`../../database/migrations/${name}`, import.meta.url));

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
      for (const file of migrations) await client.query(readFileSync(file, 'utf8'));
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
          const found = (await call(`/api/search?q=${tag.toUpperCase()}`)).data[
            'results'
          ] as Result[];
          assert.deepEqual(found.map((r) => r.href).sort(), [
            `/mandalarts/${mandalart.rows[0]?.id}`,
            '/routines',
          ]);
          assert.equal(found.find((r) => r.href === '/routines')?.snippet, 'Routine · daily');
          const both = (await call(`/api/search?q=${tag}%20reading`)).data['results'] as Result[];
          assert.deepEqual(
            both.map((r) => r.title),
            [`${tag} reading`],
          );
          assert.deepEqual((await call('/api/search?q=%25')).data['results'], []);
        });
      } finally {
        await client.query('DELETE FROM routines WHERE id = $1', [routine.rows[0]?.id]);
        await client.query('DELETE FROM mandalarts WHERE id = $1', [mandalart.rows[0]?.id]);
      }
    }),
);

// #541: a result opens the page that lists the record.
test(
  'each result links to the cadence page, the diary day or the plan tab that shows it',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (client, pool) => {
      for (const file of migrations) await client.query(readFileSync(file, 'utf8'));
      const tag = 'zq541';
      const like = `${tag}%`;
      try {
        for (const cadence of ['daily', 'weekly', 'four_week', 'twelve_week'])
          await client.query('INSERT INTO routines (name, cadence, category) VALUES ($1, $2, $3)', [
            `${tag} ${cadence} routine`,
            cadence,
            cadence === 'daily' ? 'study' : null,
          ]);
        for (const horizon of ['week', 'twelve_week', 'year', 'decade'])
          await client.query(
            'INSERT INTO plans (horizon, period_start, title) VALUES ($1, $2, $3)',
            [horizon, horizon === 'decade' ? '2026-01-01' : '2026-10-18', `${tag} ${horizon} plan`],
          );
        await client.query(
          "INSERT INTO diary_entries (entry_date, body) VALUES ('1999-05-06', $1)",
          [`${tag} diary`],
        );
        await withApi(pool, async (call) => {
          const found = (await call(`/api/search?q=${tag}`)).data['results'] as Result[];
          assert.deepEqual(Object.fromEntries(found.map((r) => [r.title.slice(6), r.href])), {
            'daily routine': '/routines',
            'weekly routine': '/weekly',
            'four_week routine': '/four-week',
            'twelve_week routine': '/twelve-week',
            'week plan': '/plans?horizon=week&periodStart=2026-10-18',
            'twelve_week plan': '/twelve-week',
            'year plan': '/plans?horizon=year&periodStart=2026-10-18',
            'decade plan': '/plans?horizon=decade&periodStart=2026-01-01',
            diary: '/records?date=1999-05-06',
          });
        });
      } finally {
        await client.query('DELETE FROM routines WHERE name LIKE $1', [like]);
        await client.query('DELETE FROM plans WHERE title LIKE $1', [like]);
        await client.query('DELETE FROM diary_entries WHERE body LIKE $1', [like]);
      }
    }),
);
