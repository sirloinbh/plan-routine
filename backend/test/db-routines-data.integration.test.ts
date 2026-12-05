import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  archiveRoutine,
  insertRoutine,
  listRoutines,
  moveRoutine,
  type NewRoutine,
  renameRoutine,
} from '../src/data/routines.js';
import { anchorSettingKey } from '../src/routines.js';
import { inTransaction } from '../src/transaction.js';
import { url, withClient } from './db-helpers.js';

const base = (name: string): NewRoutine => ({
  name,
  cadence: 'daily',
  category: 'care',
  anchorKey: anchorSettingKey,
  anchorDate: '2026-10-21',
  weekdays: null,
  timesPerWeek: null,
  unit: null,
  targetAmount: null,
});

// The data functions run against a real database without Express.
test(
  'routine data functions: insert numbers the group, move swaps, rename and archive hide or change the row',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (_client, pool) => {
      const ids: number[] = [];
      try {
        const first = await insertRoutine(pool, base('Data one'));
        const second = await insertRoutine(pool, base('Data two'));
        ids.push(first.id, second.id);
        assert.equal(second.sortOrder, first.sortOrder + 1);

        const reply = await inTransaction(pool, async (tx) => ({
          status: 200,
          body: await moveRoutine(tx, second.id, 'up'),
        }));
        const moved = (reply.body as { id: number }[]).filter((row) => ids.includes(row.id));
        assert.deepEqual(
          moved.map((row) => row.id),
          [second.id, first.id],
        );

        const renamed = await renameRoutine(pool, first.id, 'Data uno');
        assert.equal(renamed.name, 'Data uno');

        await archiveRoutine(pool, first.id);
        const left = await listRoutines(pool, 'daily');
        assert.ok(!left.some((row: { id: number }) => row.id === first.id));
        await assert.rejects(renameRoutine(pool, first.id, 'Gone'), { status: 404 });
      } finally {
        if (ids.length) await pool.query('DELETE FROM routines WHERE id = ANY($1)', [ids]);
      }
    }),
);
