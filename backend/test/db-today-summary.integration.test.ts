import assert from 'node:assert/strict';
import { test } from 'node:test';

import { listChecklist } from '../src/data/checks.js';
import { todaySummary } from '../src/today-summary.js';
import { url, withClient } from './db-helpers.js';
import { must } from './must.js';

// Tuesday and Wednesday, before any routine other tests create, so only this test's routines count.
const tuesday = '2001-02-06';
const wednesday = '2001-02-07';
// A Tuesday far ahead, on which every active routine counts.
const later = '2091-03-06';

test(
  'today_summary counts the routines due that day and leaves out skipped ones (#527)',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (client, pool) => {
      const ids: number[] = [];
      const add = async (
        name: string,
        {
          weekdays = null,
          created = '2001-01-01',
          archived = null,
        }: Partial<{
          weekdays: number[] | null;
          created: string;
          archived: string | null;
        }> = {},
      ) => {
        const { rows } = await client.query<{ id: number }>(
          `INSERT INTO routines (name, cadence, category, weekdays, created_at, archived_at)
           VALUES ($1, 'daily', 'care', $2, $3::timestamptz, $4::timestamptz) RETURNING id`,
          [
            `Summary ${name}`,
            weekdays,
            `${created}T12:00:00+09:00`,
            archived && `${archived}T12:00:00+09:00`,
          ],
        );
        const { id } = must(rows[0]);
        ids.push(id);
        return id;
      };
      const mark = (table: 'routine_checks' | 'routine_skips', id: number, date: string) =>
        client.query(`INSERT INTO ${table} (routine_id, period_start) VALUES ($1, $2)`, [id, date]);
      try {
        const first = await add('first');
        const second = await add('second');
        await add('Mon Wed Fri', { weekdays: [1, 3, 5] });
        const skipped = await add('skipped');
        await add('created the day after', { created: wednesday });
        await add('archived the day before', { archived: '2001-02-05' });
        await add('archived later', { archived: '2001-02-10' });
        for (const date of [tuesday, later]) {
          await mark('routine_checks', first, date);
          await mark('routine_checks', second, date);
          await mark('routine_skips', skipped, date);
        }

        // Due on Tuesday: first, second and the one archived later.
        const past = await todaySummary(pool, tuesday);
        assert.equal(past.headline, '2 of 3 daily routines checked');
        assert.deepEqual(past.items, [{ label: 'Done', value: '67%' }]);
        // Wednesday adds the weekday routine, the one no longer skipped and the one created that day.
        const next = await todaySummary(pool, wednesday);
        assert.equal(next.headline, '0 of 6 daily routines checked');

        // The same total as the Today page, which leaves skipped routines out of its list's count.
        const list = (await listChecklist(pool, {
          cadence: 'daily',
          periodStart: later,
          target: later,
          periodEnd: later,
        })) as { checked: boolean; skipped: boolean }[];
        const due = list.filter((row) => !row.skipped);
        assert.equal(
          (await todaySummary(pool, later)).headline,
          `${due.filter((row) => row.checked).length} of ${due.length} daily routines checked`,
        );
      } finally {
        await client.query('DELETE FROM routine_checks WHERE routine_id = ANY($1::bigint[])', [
          ids,
        ]);
        await client.query('DELETE FROM routine_skips WHERE routine_id = ANY($1::bigint[])', [ids]);
        await client.query('DELETE FROM routines WHERE id = ANY($1::bigint[])', [ids]);
      }
    }),
);
