import assert from 'node:assert/strict';
import { test } from 'node:test';

import { scheduleItems } from '../src/schedule-items.js';
import { url, withClient } from './db-helpers.js';
import { must } from './must.js';

// 2001-02-04 is a Sunday; the range ends on Wednesday, before the week does.
const range = { from: '2001-02-05', to: '2001-02-07' };

test(
  'schedule_items reads the checks of the whole week, also after the end of the range (#530)',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (client, pool) => {
      const { rows } = await client.query<{ id: number }>(
        `INSERT INTO routines (name, cadence, times_per_week) VALUES ('Schedule count', 'weekly', 3) RETURNING id`,
      );
      const id = Number(must(rows[0]).id);
      const check = (date: string) =>
        client.query('INSERT INTO routine_checks (routine_id, period_start) VALUES ($1, $2)', [
          id,
          date,
        ]);
      const statuses = async () =>
        (await scheduleItems(pool, range)).items
          .filter((item) => item.id === `routine-${id}:2001-02-04`)
          .map((item) => item.status);
      try {
        await check('2001-02-04');
        assert.deepEqual(await statuses(), ['planned']);
        await check('2001-02-06');
        await check('2001-02-09');
        assert.deepEqual(await statuses(), ['done']);
      } finally {
        await client.query('DELETE FROM routine_checks WHERE routine_id = $1', [id]);
        await client.query('DELETE FROM routines WHERE id = $1', [id]);
      }
    }),
);
