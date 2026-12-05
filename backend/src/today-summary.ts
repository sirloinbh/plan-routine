import { dailyFigures } from './data/today.js';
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
  return formatTodaySummary(date, await dailyFigures(db, date));
}
