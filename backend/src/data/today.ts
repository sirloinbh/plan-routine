import type { Db } from './routines.js';
import { onlyRow } from './rows.js';

/** How many daily routines are active on `date` and how many of them are checked. */
export async function dailyFigures(db: Db, date: string) {
  const rows = (
    await db.query<{ total: number; checked: number }>(
      `SELECT COUNT(*)::int AS total,
              COUNT(c.routine_id)::int AS checked
       FROM routines r
       LEFT JOIN routine_checks c ON c.routine_id = r.id AND c.period_start = $1
       WHERE r.cadence = 'daily' AND r.archived_at IS NULL`,
      [date],
    )
  ).rows;
  const row = onlyRow(rows);
  return { total: row.total, checked: row.checked };
}
