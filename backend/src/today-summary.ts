import type { Db } from './routine-routes.js';

// The `today_summary` tool (project-standards#1312, docs/ai-tools.md): one day's figures for the home screen.
// It returns counts and totals only, never a name, title or note a person wrote.
export type TodayFigures = { total: number; checked: number };

export function formatTodaySummary(date: string, f: TodayFigures) {
  const empty = f.total === 0;
  const percent = empty ? 0 : Math.round((f.checked / f.total) * 100);
  return {
    date,
    headline: empty ? 'No daily routines' : `${f.checked} of ${f.total} daily routines checked`,
    items: empty ? [] : [{ label: 'Done', value: `${percent}%` }],
    empty: f.checked === 0,
    path: '/',
  };
}

export async function todaySummary(db: Db, date: string) {
  const row = (
    await db.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(c.routine_id)::int AS checked
       FROM routines r
       LEFT JOIN routine_checks c ON c.routine_id = r.id AND c.period_start = $1
       WHERE r.cadence = 'daily' AND r.archived_at IS NULL`,
      [date],
    )
  ).rows[0];
  return formatTodaySummary(date, { total: row.total, checked: row.checked });
}
