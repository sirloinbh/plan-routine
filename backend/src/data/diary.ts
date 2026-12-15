import { dailyRoutineOn } from './day-records.js';
import type { Db } from './routines.js';

// Queries for the diary. Routes validate input and the date range; the SQL lives here.

export const entryColumns = `entry_date AS date, body, good_note AS "goodNote",
  regret_note AS "regretNote", tomorrow_note AS "tomorrowNote", mood, energy`;

export type DiaryDay = {
  body: string | null;
  goodNote: string | null;
  regretNote: string | null;
  tomorrowNote: string | null;
  mood: number | null;
  energy: number | null;
};

export async function findDiaryEntry(db: Db, date: string) {
  const { rows } = await db.query(
    `SELECT ${entryColumns} FROM diary_entries WHERE entry_date = $1`,
    [date],
  );
  return rows[0];
}

export type DiaryRoutine = {
  id: number;
  name: string;
  category: string | null;
  checked: boolean;
  skipped: boolean;
  skipReason: string | null;
};

// The routines of that day and their checks, to help write the feedback. Read here rather than through the
// checklist, which only answers for recent dates.
export async function listDiaryRoutines(db: Db, date: string) {
  const { rows } = await db.query<DiaryRoutine>(
    `SELECT routines.id, routines.name, routines.category,
       EXISTS (
         SELECT 1 FROM routine_checks
         WHERE routine_checks.routine_id = routines.id AND routine_checks.period_start = $1
       ) AS checked,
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

// One entry per day: saving a day that already has one replaces it.
export async function saveDiaryEntry(db: Db, date: string, input: DiaryDay) {
  const { rows } = await db.query(
    `INSERT INTO diary_entries (entry_date, body, good_note, regret_note, tomorrow_note, mood, energy)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (user_id, entry_date) DO UPDATE SET
       body = EXCLUDED.body,
       good_note = EXCLUDED.good_note,
       regret_note = EXCLUDED.regret_note,
       tomorrow_note = EXCLUDED.tomorrow_note,
       mood = EXCLUDED.mood,
       energy = EXCLUDED.energy,
       updated_at = now()
     RETURNING ${entryColumns}`,
    [
      date,
      input.body,
      input.goodNote,
      input.regretNote,
      input.tomorrowNote,
      input.mood,
      input.energy,
    ],
  );
  return rows[0];
}
