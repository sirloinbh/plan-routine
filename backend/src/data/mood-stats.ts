import { dailyRoutineOn } from '../day-records.js';
import type { Db } from './routines.js';

export type DayRow = { date: string; checked: number; total: number };
export type ScoreRow = { date: string; mood: number | null; energy: number | null };

// Per day from `first` to `current`: the daily routines expected and the ones checked. Skipped routines are left out
// (#262) and today counts only the routines already done (#294).
export async function listDayTallies(db: Db, first: string, current: string) {
  const { rows } = await db.query<DayRow>(
    `SELECT days.date,
       (SELECT count(*)::int FROM routines WHERE ${dailyRoutineOn('routines', 'days.date')}
          AND NOT EXISTS (
            SELECT 1 FROM routine_skips
            WHERE routine_skips.routine_id = routines.id AND routine_skips.period_start = days.date
          )
          AND (days.date < $2::date OR EXISTS (
            SELECT 1 FROM routine_checks
            WHERE routine_checks.routine_id = routines.id AND routine_checks.period_start = days.date
          ))) AS total,
       (SELECT count(*)::int FROM routine_checks
        JOIN routines ON routines.id = routine_checks.routine_id
        WHERE routines.cadence = 'daily' AND routine_checks.period_start = days.date) AS checked
     FROM (
       SELECT generate_series($1::date, $2::date, interval '1 day')::date AS date
     ) AS days
     ORDER BY days.date`,
    [first, current],
  );
  return rows;
}

export async function listDiaryScores(db: Db, first: string, current: string) {
  const { rows } = await db.query<ScoreRow>(
    `SELECT entry_date AS date, mood, energy FROM diary_entries
     WHERE entry_date BETWEEN $1 AND $2 AND (mood IS NOT NULL OR energy IS NOT NULL)`,
    [first, current],
  );
  return rows;
}
