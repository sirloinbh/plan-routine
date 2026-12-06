import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  deleteGoal,
  insertGoal,
  listGoalsUpTo,
  lockCurrentGoal,
  refuseUnchangedGoal,
  saveGoalReviews,
  updateGoalTitle,
} from '../src/data/goals.js';
import { inTransaction } from '../src/transaction.js';
import { url, withClient } from './db-helpers.js';
import { must } from './must.js';

// A period far from any real data, so the test cannot touch real goals.
const period = '2090-01-01';

// The data functions run against a real database without Express.
test(
  'goal data functions: insert numbers the period, a title changes only in its period, a review saves once',
  { skip: !url, timeout: 30_000 },
  () =>
    withClient(async (_client, pool) => {
      try {
        const first = must(await insertGoal(pool, period, 'Goal one'));
        const second = must(await insertGoal(pool, period, 'Goal two'));
        assert.equal(first.title, 'Goal one');

        assert.equal(
          (await updateGoalTitle(pool, first.id, period, 'Goal uno'))?.title,
          'Goal uno',
        );
        assert.equal(await updateGoalTitle(pool, first.id, '2090-03-26', 'Other'), undefined);
        await assert.rejects(refuseUnchangedGoal(pool, first.id), { status: 400 });
        await assert.rejects(refuseUnchangedGoal(pool, 2_000_000_000), { status: 404 });

        const reply = await inTransaction(pool, async (tx) => {
          assert.equal(await lockCurrentGoal(tx, second.id, period), true);
          const goals = await saveGoalReviews(tx, [
            { id: second.id, achieved: true, note: 'Done' },
          ]);
          return { status: 200, body: goals };
        });
        const reviewed = must((reply.body as { achieved: boolean; reviewNote: string }[])[0]);
        assert.deepEqual([reviewed.achieved, reviewed.reviewNote], [true, 'Done']);

        const listed = await listGoalsUpTo(pool, period);
        assert.deepEqual(
          listed.filter((row) => [first.id, second.id].includes(row.id)).map((row) => row.title),
          ['Goal uno', 'Goal two'],
        );
        assert.deepEqual(await deleteGoal(pool, first.id, period), { id: first.id });
        assert.equal(await deleteGoal(pool, first.id, period), undefined);
      } finally {
        await pool.query("DELETE FROM plans WHERE horizon = 'twelve_week' AND period_start = $1", [
          period,
        ]);
      }
    }),
);
