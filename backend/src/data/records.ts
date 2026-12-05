import { dailyRoutineOn } from '../day-records.js';
import { entryColumns } from './diary.js';
import type { Db } from './routines.js';

// Queries for the records pages (calendar month and one day). Read-only.

export type DayRecord = { date: string; total: number; checked: number; hasDiary: boolean };

// One row per day from `firstDay` to `lastDay`: the daily routines that counted, how many were checked, and
// whether the day has a diary entry. A skipped routine is left out of the total.
export async function listMonthDays(db: Db, firstDay: string, lastDay: string) {
  const { rows } = await db.query<DayRecord>(
    `SELECT days.date,
       (SELECT count(*)::int FROM routines WHERE ${dailyRoutineOn('routines', 'days.date')}
          AND NOT EXISTS (
            SELECT 1 FROM routine_skips
            WHERE routine_skips.routine_id = routines.id AND routine_skips.period_start = days.date
          )) AS total,
       (SELECT count(*)::int FROM routine_checks
        JOIN routines ON routines.id = routine_checks.routine_id
        WHERE routines.cadence = 'daily' AND routine_checks.period_start = days.date) AS checked,
       EXISTS (SELECT 1 FROM diary_entries WHERE entry_date = days.date) AS "hasDiary"
     FROM (
       SELECT generate_series($1::date, $2::date, interval '1 day')::date AS date
     ) AS days
     ORDER BY days.date`,
    [firstDay, lastDay],
  );
  return rows;
}

export type DayRoutine = { id: number; checked: boolean; skipped: boolean };

export async function listDayRoutines(db: Db, date: string) {
  const { rows } = await db.query<DayRoutine>(
    `SELECT routines.id, routines.name, routines.cadence, routines.category,
       routines.sort_order AS "sortOrder",
       routines.archived_at IS NOT NULL AS archived,
       EXISTS (
         SELECT 1 FROM routine_checks
         WHERE routine_checks.routine_id = routines.id AND routine_checks.period_start = $1
       ) AS checked,
       routines.unit,
       CASE WHEN routines.unit IS NULL THEN NULL ELSE (
         SELECT c.amount FROM routine_checks c
         WHERE c.routine_id = routines.id AND c.period_start = $1
       ) END AS amount,
       EXISTS (
         SELECT 1 FROM routine_skips
         WHERE routine_skips.routine_id = routines.id AND routine_skips.period_start = $1
       ) AS skipped,
       (SELECT s.reason FROM routine_skips s
        WHERE s.routine_id = routines.id AND s.period_start = $1) AS "skipReason"
     FROM routines
     WHERE ${dailyRoutineOn('routines', '$1::date')}
     ORDER BY routines.category, routines.sort_order, routines.id`,
    [date],
  );
  return rows;
}

export async function findDayDiary(db: Db, date: string) {
  const { rows } = await db.query(
    `SELECT ${entryColumns} FROM diary_entries WHERE entry_date = $1`,
    [date],
  );
  return rows[0];
}
