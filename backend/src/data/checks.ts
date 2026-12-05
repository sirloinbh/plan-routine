import type { PoolClient } from 'pg';

import type { Cadence } from '../periods.js';
import type { Db } from './routines.js';
import { routineColumns } from './routines.js';

// Queries for checks and skips and the checklist. Routes validate input, apply the editable-days rule and decide the
// period; the SQL and the row locks live here.

export type ChecklistFilter = {
  cadence: string;
  periodStart: string;
  target: string;
  periodEnd: string;
};

// Active routines of the cadence with their check, amount, skip and project link for the period holding `target`.
// An archived routine keeps its checks but leaves the checklist.
export async function listChecklist(db: Db, filter: ChecklistFilter) {
  const { rows } = await db.query(
    `SELECT ${routineColumns}, EXISTS (
       SELECT 1 FROM routine_checks
       WHERE routine_checks.routine_id = routines.id
         AND routine_checks.period_start = CASE WHEN routines.times_per_week IS NULL THEN $2::date ELSE $3::date END
     ) AS checked,
     CASE WHEN routines.unit IS NULL THEN NULL ELSE (
       SELECT routine_checks.amount FROM routine_checks
       WHERE routine_checks.routine_id = routines.id
         AND routine_checks.period_start = CASE WHEN routines.times_per_week IS NULL THEN $2::date ELSE $3::date END
     ) END AS amount,
     CASE WHEN routines.times_per_week IS NULL THEN NULL ELSE (
       SELECT count(*)::int FROM routine_checks
       WHERE routine_checks.routine_id = routines.id
         AND routine_checks.period_start BETWEEN $2::date AND $4::date
     ) END AS "weekChecks",
     EXISTS (
       SELECT 1 FROM routine_skips
       WHERE routine_skips.routine_id = routines.id AND routine_skips.period_start = $2
     ) AS skipped,
     (SELECT s.reason FROM routine_skips s
      WHERE s.routine_id = routines.id AND s.period_start = $2) AS "skipReason",
     (SELECT p.name FROM project_links p WHERE p.id = routines.project_link_id) AS "linkName",
     (SELECT p.url FROM project_links p WHERE p.id = routines.project_link_id) AS "linkUrl"
     FROM routines
     WHERE archived_at IS NULL AND cadence = $1
       AND (
         weekdays IS NULL OR EXTRACT(DOW FROM $2::date)::int = ANY(weekdays)
         OR EXISTS (
           SELECT 1 FROM routine_checks
           WHERE routine_checks.routine_id = routines.id AND routine_checks.period_start = $2::date
         )
         OR EXISTS (
           SELECT 1 FROM routine_skips
           WHERE routine_skips.routine_id = routines.id AND routine_skips.period_start = $2::date
         )
       )
     ORDER BY category, sort_order, routines.id`,
    [filter.cadence, filter.periodStart, filter.target, filter.periodEnd],
  );
  return rows;
}

export type LockedRoutine = { cadence: Cadence; timesPerWeek: number | null; hasUnit: boolean };

// Locks the active routine row, so a concurrent archive, check or skip of it waits and a period is never both
// checked and skipped; undefined when it is missing or archived.
export async function lockRoutineForCheck(client: PoolClient, id: number) {
  const { rows } = await client.query<LockedRoutine>(
    `SELECT cadence, times_per_week AS "timesPerWeek", unit IS NOT NULL AS "hasUnit"
     FROM routines WHERE id = $1 AND archived_at IS NULL FOR UPDATE`,
    [id],
  );
  return rows[0];
}

export async function isSkipped(client: PoolClient, id: number, periodStart: string) {
  const { rows } = await client.query(
    'SELECT 1 FROM routine_skips WHERE routine_id = $1 AND period_start = $2',
    [id, periodStart],
  );
  return rows[0] !== undefined;
}

// `amount` undefined keeps the stored amount of an existing check; null clears it.
export async function saveCheck(
  client: PoolClient,
  id: number,
  checkStart: string,
  amount: number | null | undefined,
) {
  await client.query(
    `INSERT INTO routine_checks (routine_id, period_start, amount) VALUES ($1, $2, $3)
     ON CONFLICT (routine_id, period_start) DO UPDATE
     SET amount = CASE WHEN $4::boolean THEN EXCLUDED.amount ELSE routine_checks.amount END`,
    [id, checkStart, amount ?? null, amount !== undefined],
  );
}

export async function removeCheck(client: PoolClient, id: number, checkStart: string) {
  await client.query('DELETE FROM routine_checks WHERE routine_id = $1 AND period_start = $2', [
    id,
    checkStart,
  ]);
}

export async function hasCheckInPeriod(
  client: PoolClient,
  id: number,
  periodStart: string,
  periodEnd: string,
) {
  const { rows } = await client.query(
    `SELECT 1 FROM routine_checks
     WHERE routine_id = $1 AND period_start BETWEEN $2 AND $3`,
    [id, periodStart, periodEnd],
  );
  return rows[0] !== undefined;
}

// One row per period; a repeat replaces the reason.
export async function saveSkip(
  client: PoolClient,
  id: number,
  periodStart: string,
  reason: string | null,
) {
  await client.query(
    `INSERT INTO routine_skips (routine_id, period_start, reason) VALUES ($1, $2, $3)
     ON CONFLICT (routine_id, period_start) DO UPDATE SET reason = EXCLUDED.reason`,
    [id, periodStart, reason],
  );
}

export async function removeSkip(client: PoolClient, id: number, periodStart: string) {
  await client.query('DELETE FROM routine_skips WHERE routine_id = $1 AND period_start = $2', [
    id,
    periodStart,
  ]);
}
