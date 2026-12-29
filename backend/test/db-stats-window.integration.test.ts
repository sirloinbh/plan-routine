import assert from 'node:assert/strict';
import { test } from 'node:test';

import { operations } from '../src/openapi.js';
import {
  buildStats,
  type StatsCheck,
  type StatsRoutine,
  type StatsSkip,
} from '../src/routine-stats.js';
import { routineAnchorDate } from '../src/routines.js';
import { url, withClient } from './db-helpers.js';
import { withApi } from './helpers.js';
import { must } from './must.js';
import { expectResponse } from './standard/response.js';

// Issue #403: GET /api/stats reads only a window of checks in full. This compares its output with
// buildStats over every stored row (what the endpoint did before) on a fixed, year-long data set.
test(
  'the bounded stats read matches buildStats over the whole history',
  { skip: !url, timeout: 60_000 },
  () =>
    withClient(async (client, pool) => {
      const today = '2031-06-15';
      const created: number[] = [];
      const add = async (
        name: string,
        cadence: string,
        extra: { weekdays?: number[]; timesPerWeek?: number; unit?: string } = {},
      ) => {
        const { rows } = await client.query<{ id: number }>(
          `INSERT INTO routines (name, cadence, category, created_at, weekdays, times_per_week, unit)
           VALUES ($1, $2, CASE WHEN $2 = 'daily' THEN 'exercise' END, '2030-03-01T00:00:00Z', $3, $4, $5) RETURNING id`,
          [name, cadence, extra.weekdays ?? null, extra.timesPerWeek ?? null, extra.unit ?? null],
        );
        created.push(must(rows[0]).id);
        return must(rows[0]).id;
      };
      try {
        const daily = await add('Window daily', 'daily');
        const weekdays = await add('Window weekdays', 'daily', { weekdays: [1, 3, 5] });
        const pages = await add('Window pages', 'daily', { unit: 'pages' });
        const threePerWeek = await add('Window 3 per week', 'weekly', { timesPerWeek: 3 });
        const weekly = await add('Window weekly', 'weekly');
        const fourWeek = await add('Window 4-week', 'four_week');
        const twelveWeek = await add('Window 12-week', 'twelve_week');
        // Roughly 15 months of checks with gaps, so streaks end and restart before and inside the window.
        const dayChecks = (id: number, every: number, amount: boolean) =>
          client.query(
            `INSERT INTO routine_checks (routine_id, period_start, amount)
             SELECT $1, d::date, CASE WHEN $3 THEN (extract(day FROM d)::int % 7) + 1 END
             FROM generate_series('2030-03-01'::date, $4::date, '1 day') AS d
             WHERE (d::date - '2030-03-01'::date) % $2 <> 0`,
            [id, every, amount, today],
          );
        await dayChecks(daily, 9, false);
        await dayChecks(weekdays, 5, false);
        await dayChecks(pages, 4, true);
        await dayChecks(threePerWeek, 3, false);
        for (const [id, step] of [
          [weekly, 7],
          [fourWeek, 28],
          [twelveWeek, 84],
        ])
          await client.query(
            `INSERT INTO routine_checks (routine_id, period_start)
             SELECT $1, d::date FROM generate_series('2030-03-03'::date, $3::date, $2 * interval '1 day') AS d
             WHERE extract(epoch FROM d - '2030-03-03'::date)::int / 86400 % 5 <> 0`,
            [id, step, today],
          );
        await client.query(
          `INSERT INTO routine_skips (routine_id, period_start, reason)
           SELECT $1, d::date, 'rest' FROM generate_series('2030-04-01'::date, '2031-06-01'::date, '37 days') AS d
           ON CONFLICT DO NOTHING`,
          [daily],
        );
        await client.query(
          `INSERT INTO routine_skips (routine_id, period_start)
           SELECT $1, d::date FROM generate_series('2030-06-02'::date, '2031-05-25'::date, '70 days') AS d
           ON CONFLICT DO NOTHING`,
          [weekly],
        );

        // The old read: every row of every table.
        const routines = await pool.query<StatsRoutine>(
          `SELECT id, name, cadence, category, sort_order AS "sortOrder",
             (created_at AT TIME ZONE 'Asia/Seoul')::date AS "createdOn",
             (archived_at AT TIME ZONE 'Asia/Seoul')::date AS "archivedOn",
             weekdays, times_per_week AS "timesPerWeek", unit, target_amount AS "targetAmount"
           FROM routines
           ORDER BY cadence, category, sort_order, routines.id`,
        );
        const checks = await pool.query<StatsCheck>(
          `SELECT routine_id AS "routineId", period_start AS "periodStart", amount FROM routine_checks`,
        );
        const skips = await pool.query<StatsSkip>(
          `SELECT routine_id AS "routineId", period_start AS "periodStart" FROM routine_skips`,
        );
        const expected = buildStats({
          today,
          anchorDate: await routineAnchorDate(pool, today),
          routines: routines.rows,
          checks: checks.rows,
          skips: skips.rows,
        });

        await withApi(
          pool,
          async (call) => {
            const { status, data } = await call('/api/stats');
            assert.equal(status, 200);
            assert.deepEqual(data, JSON.parse(JSON.stringify(expected)));
            // The Today page's own endpoint gives the same streak.
            const today = await call('/api/stats/day-streak');
            expectResponse(operations, 'GET /api/stats/day-streak', today);
            assert.deepEqual(today.data, { dayStreak: expected.dayStreak });
            const items = (data as typeof expected).items;
            // The data set really exercises streaks that start before the window.
            const bestOf = (id: number) => items.find((item) => item.id === id)!.streak.best;
            for (const id of [daily, weekdays, threePerWeek, weekly])
              assert.ok(bestOf(id) > 0, `routine ${id} has a streak`);
          },
          { today: () => today },
        );
      } finally {
        if (created.length) {
          await client.query('DELETE FROM routine_checks WHERE routine_id = ANY($1)', [created]);
          await client.query('DELETE FROM routine_skips WHERE routine_id = ANY($1)', [created]);
          await client.query('DELETE FROM routines WHERE id = ANY($1)', [created]);
        }
      }
    }),
);
