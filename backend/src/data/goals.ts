import type { Pool, PoolClient } from 'pg';

import { HttpError } from '../standard/http.js';

// Queries for twelve-week goals (rows of `plans`). Routes validate input and decide the period; the SQL, the row
// locks and their order live here.

export type Db = Pool | PoolClient;

const goalColumns = `id, period_start AS "periodStart", title, achieved,
  review_note AS "reviewNote", reviewed_at AS "reviewedAt"`;
export const goalNotFound = 'Goal not found';
const pastGoal = 'Goals of past periods cannot be edited';

export type GoalRow = {
  id: number;
  periodStart: string;
  title: string;
  achieved: boolean | null;
  reviewNote: string | null;
  reviewedAt: string | null;
};

type LinkedRoutine = { id: number; name: string; goalId: number };

// Goals of the current period and every earlier one, newest period first.
export async function listGoalsUpTo(db: Db, periodStart: string) {
  const { rows } = await db.query<GoalRow>(
    `SELECT ${goalColumns} FROM plans
     WHERE horizon = 'twelve_week' AND period_start <= $1
     ORDER BY period_start DESC, sort_order, plans.id`,
    [periodStart],
  );
  return rows;
}

// Only active daily and weekly routines can serve a goal, and only those are shown.
export async function listLinkedRoutines(db: Db, goalIds: number[]) {
  const { rows } = await db.query<LinkedRoutine>(
    `SELECT r.id, r.name, l.plan_id AS "goalId"
     FROM plan_routines l JOIN routines r ON r.id = l.routine_id
     WHERE l.plan_id = ANY($1::bigint[]) AND r.archived_at IS NULL
       AND r.cadence IN ('daily', 'weekly')
     ORDER BY CASE r.cadence WHEN 'daily' THEN 0 ELSE 1 END, r.category, r.sort_order, r.id`,
    [goalIds],
  );
  return rows;
}

export async function insertGoal(db: Db, periodStart: string, title: string) {
  const { rows } = await db.query<GoalRow>(
    `INSERT INTO plans (horizon, period_start, title, sort_order)
     SELECT 'twelve_week', $1::date, $2, COALESCE(MAX(sort_order) + 1, 0) FROM plans
     WHERE horizon = 'twelve_week' AND period_start = $1::date
     RETURNING ${goalColumns}`,
    [periodStart, title],
  );
  return rows[0];
}

// Throws why a goal outside the current period could not be changed: 400 for a past period, 404 for no goal.
export async function refuseUnchangedGoal(db: Db, id: number): Promise<never> {
  const { rows } = await db.query("SELECT 1 FROM plans WHERE id = $1 AND horizon = 'twelve_week'", [
    id,
  ]);
  throw rows[0] ? new HttpError(400, pastGoal) : new HttpError(404, goalNotFound);
}

// Undefined when the goal is not in the current period.
export async function updateGoalTitle(db: Db, id: number, periodStart: string, title: string) {
  const { rows } = await db.query<GoalRow>(
    `UPDATE plans SET title = $1, updated_at = now()
     WHERE id = $2 AND horizon = 'twelve_week' AND period_start = $3 RETURNING ${goalColumns}`,
    [title, id, periodStart],
  );
  return rows[0];
}

// Locks the goal for the rest of the transaction; false when it is not in the current period.
export async function lockCurrentGoal(client: PoolClient, id: number, periodStart: string) {
  const { rows } = await client.query(
    "SELECT id FROM plans WHERE id = $1 AND horizon = 'twelve_week' AND period_start = $2 FOR UPDATE",
    [id, periodStart],
  );
  return rows[0] !== undefined;
}

// Replaces the goal's links. FOR SHARE makes a concurrent archive wait, so an archived routine cannot gain a link;
// 400 when one of the routines cannot be linked. Run it in a transaction.
export async function replaceGoalRoutines(client: PoolClient, id: number, routineIds: number[]) {
  const allowed = await client.query(
    `SELECT id FROM routines
     WHERE id = ANY($1::bigint[]) AND archived_at IS NULL AND cadence IN ('daily', 'weekly')
     ORDER BY id FOR SHARE`,
    [routineIds],
  );
  if (allowed.rows.length !== routineIds.length) {
    throw new HttpError(400, 'Some routines cannot be linked. Please check again');
  }
  await client.query('DELETE FROM plan_routines WHERE plan_id = $1', [id]);
  await client.query(
    `INSERT INTO plan_routines (plan_id, routine_id)
     SELECT $1, unnest($2::bigint[])`,
    [id, routineIds],
  );
}

// Undefined when the goal is not in the current period.
export async function deleteGoal(db: Db, id: number, periodStart: string) {
  const { rows } = await db.query(
    "DELETE FROM plans WHERE id = $1 AND horizon = 'twelve_week' AND period_start = $2 RETURNING id",
    [id, periodStart],
  );
  return rows[0];
}

export type GoalReview = { id: number; achieved: boolean | null; note: string | null };

// Locks the goals in id order and returns their period starts (fewer rows than ids means a goal is missing).
export async function lockGoalPeriods(client: PoolClient, ids: number[]) {
  const { rows } = await client.query<{ periodStart: string }>(
    `SELECT period_start AS "periodStart" FROM plans
     WHERE id = ANY($1::bigint[]) AND horizon = 'twelve_week' ORDER BY id FOR UPDATE`,
    [ids],
  );
  return rows;
}

// One statement for all reviews (#154). A review whose answers did not change is left untouched, so re-saving
// does not move reviewed_at. Clearing both answers takes the goal back to "not reviewed yet". The plan status follows
// the Achieved answer only when that answer changes, so saving a note keeps a status set on the Plans page (#531).
export async function saveGoalReviews(client: PoolClient, reviews: GoalReview[]) {
  const ids = reviews.map((review) => review.id);
  await client.query(
    `UPDATE plans AS goal
     SET achieved = review.achieved, review_note = review.note,
         status = CASE WHEN goal.achieved IS NOT DISTINCT FROM review.achieved THEN goal.status
                      WHEN review.achieved THEN 'done'
                      WHEN review.achieved IS NOT NULL THEN 'dropped'
                      WHEN goal.status IN ('done', 'dropped') THEN 'planned'
                      ELSE goal.status END,
         reviewed_at = CASE WHEN review.achieved IS NULL AND review.note IS NULL THEN NULL ELSE now() END,
         updated_at = now()
     FROM unnest($1::bigint[], $2::boolean[], $3::text[]) AS review(id, achieved, note)
     WHERE goal.id = review.id
       AND (goal.achieved IS DISTINCT FROM review.achieved OR goal.review_note IS DISTINCT FROM review.note)`,
    [ids, reviews.map((review) => review.achieved), reviews.map((review) => review.note)],
  );
  const { rows } = await client.query<GoalRow>(
    `SELECT ${goalColumns} FROM plans WHERE id = ANY($1::bigint[]) AND horizon = 'twelve_week'
     ORDER BY sort_order, plans.id`,
    [ids],
  );
  return rows;
}
