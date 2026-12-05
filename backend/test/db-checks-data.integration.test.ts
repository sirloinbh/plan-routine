import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  hasCheckInPeriod,
  isSkipped,
  listChecklist,
  lockRoutineForCheck,
  removeCheck,
  removeSkip,
  saveCheck,
  saveSkip,
} from '../src/data/checks.js';
import { insertRoutine } from '../src/data/routines.js';
import { anchorSettingKey } from '../src/routines.js';
import { inTransaction } from '../src/transaction.js';
import { url, withClient } from './db-helpers.js';

const day = '2026-10-21';

// The data functions run against a real database without Express.
test(
  'check data functions: a check and a skip show on the checklist and exclude each other by their callers',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (_client, pool) => {
      let id = 0;
      try {
        const routine = await insertRoutine(pool, {
          name: 'Data check',
          cadence: 'daily',
          category: 'care',
          anchorKey: anchorSettingKey,
          anchorDate: day,
          weekdays: null,
          timesPerWeek: null,
          unit: 'min',
          targetAmount: null,
        });
        id = routine.id;
        const filter = { cadence: 'daily', periodStart: day, target: day, periodEnd: day };
        const item = async () =>
          (await listChecklist(pool, filter)).find((row: { id: number }) => row.id === id);

        await inTransaction(pool, async (tx) => {
          assert.equal((await lockRoutineForCheck(tx, id))?.hasUnit, true);
          await saveCheck(tx, id, day, 30);
          // Left out keeps the amount; null clears it.
          await saveCheck(tx, id, day, undefined);
          assert.equal(await hasCheckInPeriod(tx, id, day, day), true);
          return { status: 200, body: null };
        });
        assert.deepEqual([(await item())?.checked, (await item())?.amount], [true, 30]);

        await inTransaction(pool, async (tx) => {
          await removeCheck(tx, id, day);
          await saveSkip(tx, id, day, 'Sick');
          await saveSkip(tx, id, day, 'Travel');
          assert.equal(await isSkipped(tx, id, day), true);
          return { status: 200, body: null };
        });
        const skipped = await item();
        assert.deepEqual(
          [skipped?.checked, skipped?.skipped, skipped?.skipReason],
          [false, true, 'Travel'],
        );

        await inTransaction(pool, async (tx) => {
          await removeSkip(tx, id, day);
          return { status: 200, body: null };
        });
        assert.equal((await item())?.skipped, false);

        await inTransaction(pool, async (tx) => {
          assert.equal(await lockRoutineForCheck(tx, 2_000_000_000), undefined);
          return { status: 200, body: null };
        });
      } finally {
        if (id) await pool.query('DELETE FROM routines WHERE id = $1', [id]);
      }
    }),
);
