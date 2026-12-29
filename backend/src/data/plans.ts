import type { PoolClient } from 'pg';

import type { PlanHorizon } from '../periods.js';
import type { Db } from './routines.js';
import { onlyRow } from './rows.js';

// Queries for plans. Routes validate input and call these; the SQL and the row lock live here.

const planColumns = `id, horizon, period_start AS "periodStart", title, description,
  sort_order AS "sortOrder", status`;

export type PlanRow = {
  id: number;
  horizon: PlanHorizon;
  periodStart: string;
  title: string;
  description: string | null;
  sortOrder: number;
  status: string;
};

// The plans of one period. Decades overlap, one starting every January 1, so a decade plan is listed in each of its ten
// years, not only in its first (#528); `periodStart` is then January 1 of the year asked for.
export async function listPlans(db: Db, horizon: PlanHorizon, periodStart: string) {
  const inPeriod =
    horizon === 'decade'
      ? `period_start <= $2::date AND period_start > $2::date - interval '10 years'`
      : 'period_start = $2';
  const { rows } = await db.query<PlanRow>(
    `SELECT ${planColumns} FROM plans WHERE horizon = $1 AND ${inPeriod}
     ORDER BY period_start, sort_order, id`,
    [horizon, periodStart],
  );
  return rows;
}

// The new plan goes to the end of its period's list.
export async function insertPlan(
  db: Db,
  input: {
    horizon: PlanHorizon;
    periodStart: string;
    title: string;
    description: string | null;
    status: string;
  },
) {
  const { rows } = await db.query<PlanRow>(
    `INSERT INTO plans (horizon, period_start, title, description, status, sort_order)
     SELECT $1, $2::date, $3, $4, $5, COALESCE(MAX(sort_order) + 1, 0) FROM plans
     WHERE horizon = $1 AND period_start = $2::date
     RETURNING ${planColumns}`,
    [input.horizon, input.periodStart, input.title, input.description, input.status],
  );
  return onlyRow(rows);
}

// Locks the row so the update that follows sees the same values. Run it in a transaction.
export async function lockPlan(client: PoolClient, id: number) {
  const { rows } = await client.query<PlanRow>(
    `SELECT ${planColumns} FROM plans WHERE id = $1 FOR UPDATE`,
    [id],
  );
  return rows[0];
}

// A plan moved to another period goes to the end of that period's list.
export async function updatePlan(
  db: Db,
  id: number,
  horizon: PlanHorizon,
  values: { title: string; description: string | null; status: string; periodStart: string },
) {
  const { rows } = await db.query<PlanRow>(
    `UPDATE plans SET title = $1, description = $2, status = $3, period_start = $4::date,
       sort_order = CASE WHEN $4::date = period_start THEN sort_order ELSE
         (SELECT COALESCE(MAX(sort_order) + 1, 0) FROM plans WHERE horizon = $5 AND period_start = $4::date) END,
       updated_at = now()
     WHERE id = $6 RETURNING ${planColumns}`,
    [values.title, values.description, values.status, values.periodStart, horizon, id],
  );
  return onlyRow(rows);
}

export async function deletePlan(db: Db, id: number) {
  const { rows } = await db.query<PlanRow>(
    `DELETE FROM plans WHERE id = $1 RETURNING ${planColumns}`,
    [id],
  );
  return rows[0];
}
