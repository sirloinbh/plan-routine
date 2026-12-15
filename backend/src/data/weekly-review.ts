import type { StatsCheck } from '../routine-stats.js';
import type { ReviewRoutine } from '../weekly-review.js';
import type { Db } from './routines.js';

// Queries for the weekly review. Routes validate the week; the SQL lives here.

const noteColumns = `went_well AS "wentWell", to_change AS "toChange"`;

export type ReviewNotes = { wentWell: string | null; toChange: string | null };

// Daily and weekly routines, archived ones included (their past weeks still count).
export async function listReviewRoutines(db: Db) {
  const { rows } = await db.query<ReviewRoutine>(
    `SELECT id, name, cadence, category, sort_order AS "sortOrder",
       (created_at AT TIME ZONE 'Asia/Seoul')::date AS "createdOn",
       (archived_at AT TIME ZONE 'Asia/Seoul')::date AS "archivedOn",
       weekdays, times_per_week AS "timesPerWeek"
     FROM routines WHERE cadence IN ('daily', 'weekly')
     ORDER BY cadence, category, sort_order, routines.id`,
  );
  return rows;
}

export async function listWeekChecks(db: Db, start: string, end: string) {
  const { rows } = await db.query<StatsCheck>(
    `SELECT routine_id AS "routineId", period_start AS "periodStart"
     FROM routine_checks WHERE period_start BETWEEN $1 AND $2`,
    [start, end],
  );
  return rows;
}

export async function listWeekSkips(db: Db, start: string, end: string) {
  const { rows } = await db.query<StatsCheck>(
    `SELECT routine_id AS "routineId", period_start AS "periodStart"
     FROM routine_skips WHERE period_start BETWEEN $1 AND $2`,
    [start, end],
  );
  return rows;
}

export async function findReviewNotes(db: Db, week: string) {
  const { rows } = await db.query<ReviewNotes>(
    `SELECT ${noteColumns} FROM weekly_reviews WHERE week_start = $1`,
    [week],
  );
  return rows[0];
}

export async function saveReviewNotes(db: Db, week: string, notes: ReviewNotes) {
  const { rows } = await db.query<ReviewNotes>(
    `INSERT INTO weekly_reviews (week_start, went_well, to_change) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, week_start) DO UPDATE
     SET went_well = EXCLUDED.went_well, to_change = EXCLUDED.to_change, updated_at = now()
     RETURNING ${noteColumns}`,
    [week, notes.wentWell, notes.toChange],
  );
  return rows[0];
}
