import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  archiveRoutine,
  insertRoutine,
  listArchivedRoutines,
  listRoutines,
  moveRoutine,
  type NewRoutine,
  renameInCategory,
  renameRoutine,
  restoreRoutine,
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
          body: await moveRoutine(tx, second.id, { direction: 'up' }),
        }));
        const moved = (reply.body as { id: number }[]).filter((row) => ids.includes(row.id));
        assert.deepEqual(
          moved.map((row) => row.id),
          [second.id, first.id],
        );

        // A position puts the routine there in one step (#413): back to the end, then to the front.
        const toPosition = async (id: number, position: number) =>
          (
            await inTransaction(pool, async (tx) => ({
              status: 200,
              body: await moveRoutine(tx, id, { position }),
            }))
          ).body as { id: number }[];
        const third = await insertRoutine(pool, base('Data three'));
        ids.push(third.id);
        const only = (rows: { id: number }[]) =>
          rows.map((row) => row.id).filter((id) => ids.includes(id));
        assert.deepEqual(only(await toPosition(second.id, 999)), [first.id, third.id, second.id]);
        const front = await toPosition(second.id, 0);
        assert.equal(front[0]?.id, second.id);
        assert.deepEqual(only(front), [second.id, first.id, third.id]);

        const renamed = await renameRoutine(pool, first.id, 'Data uno');
        assert.equal(renamed.name, 'Data uno');

        await archiveRoutine(pool, first.id);
        const left = await listRoutines(pool, 'daily');
        assert.ok(!left.some((row: { id: number }) => row.id === first.id));
        // #543: only the archived one is in the archived list of its cadence, last archived first.
        assert.deepEqual(only(await listArchivedRoutines(pool, 'daily')), [first.id]);
        assert.deepEqual(only(await listArchivedRoutines(pool, 'weekly')), []);
        await archiveRoutine(pool, third.id);
        assert.deepEqual(only(await listArchivedRoutines(pool)), [third.id, first.id]);
        await assert.rejects(renameRoutine(pool, first.id, 'Gone'), { status: 404 });

        // Restore (#413): back at the end of its group, once; a routine that is not archived is a 404.
        const last = await insertRoutine(pool, base('Data last'));
        ids.push(last.id);
        const restored = await restoreRoutine(pool, first.id);
        assert.ok(restored.sortOrder > last.sortOrder);
        const back = await listRoutines(pool, 'daily');
        assert.ok(back.some((row: { id: number }) => row.id === first.id));
        assert.deepEqual(only(await listArchivedRoutines(pool, 'daily')), [third.id]);
        await assert.rejects(restoreRoutine(pool, first.id), { status: 404 });
      } finally {
        if (ids.length) await pool.query('DELETE FROM routines WHERE id = ANY($1)', [ids]);
      }
    }),
);

test(
  'a daily routine moved to another category goes to its end and keeps its checks (#546)',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (client, pool) => {
      const ids: number[] = [];
      try {
        const care = await insertRoutine(pool, base('Move care'));
        const study = await insertRoutine(pool, { ...base('Move study'), category: 'study' });
        ids.push(care.id, study.id);
        await client.query(
          "INSERT INTO routine_checks (routine_id, period_start) VALUES ($1, '2026-10-21')",
          [care.id],
        );
        const move = async (category: string) =>
          (
            await inTransaction(pool, async (tx) => ({
              status: 200,
              body: await renameInCategory(tx, care.id, 'Moved', category),
            }))
          ).body as { name: string; category: string; sortOrder: number };
        const moved = await move('study');
        assert.deepEqual(
          [moved.name, moved.category, moved.sortOrder],
          ['Moved', 'study', study.sortOrder + 1],
        );
        // The same request again changes nothing.
        assert.equal((await move('study')).sortOrder, moved.sortOrder);
        const checks = await client.query('SELECT 1 FROM routine_checks WHERE routine_id = $1', [
          care.id,
        ]);
        assert.equal(checks.rowCount, 1);
      } finally {
        await client.query('DELETE FROM routine_checks WHERE routine_id = ANY($1::bigint[])', [
          ids,
        ]);
        await client.query('DELETE FROM routines WHERE id = ANY($1::bigint[])', [ids]);
      }
    }),
);
