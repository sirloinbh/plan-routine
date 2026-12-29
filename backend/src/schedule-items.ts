import { z } from 'zod/v4';

import { anchorSettingKey, type Db } from './data/routines.js';
import {
  addDays,
  type Cadence,
  calendarDate,
  daysBetween,
  periodFor,
  weekdayOf,
} from './periods.js';
import { checkLookup, type StatsCheck } from './routine-stats.js';

// The `schedule_items` tool (project-standards#1721, docs/ai-tools.md): the routines due in a date range for the
// personal assistant in home. A daily routine is one item per day it runs; a weekly, 4-week or 12-week routine is one
// item per period, dated at the period start or the range start, whichever is later. Skip reasons are never returned.
const maxRangeDays = 62;
const maxItems = 200;
const maxTitle = 60;

export const scheduleRange = z
  .object({ from: calendarDate, to: calendarDate })
  .refine((r) => r.from <= r.to, { error: '`from` must not be after `to`' })
  .refine((r) => daysBetween(r.from, r.to) < maxRangeDays, {
    error: `The range is at most ${maxRangeDays} days`,
  });

export type RoutineRow = {
  id: number;
  name: string;
  cadence: Cadence;
  category: string | null;
  weekdays: number[] | null;
  timesPerWeek: number | null;
};

export type ScheduleItem = {
  id: string;
  kind: 'workout' | 'study' | 'routine';
  title: string;
  start: string;
  minutes: null;
  fixed: false;
  status: 'planned' | 'done' | 'skipped';
  path: string;
};

const kindOf = (category: string | null): ScheduleItem['kind'] =>
  category === 'exercise'
    ? 'workout'
    : category === 'study' || category === 'reading'
      ? 'study'
      : 'routine';

const cadenceText: Record<Exclude<Cadence, 'daily'>, string> = {
  weekly: 'this week',
  four_week: 'these 4 weeks',
  twelve_week: 'these 12 weeks',
};

const cut = (text: string) => (text.length > maxTitle ? `${text.slice(0, maxTitle - 1)}…` : text);

function titleOf(r: RoutineRow) {
  if (r.cadence === 'daily') return cut(r.name);
  const times = r.timesPerWeek ? `${r.timesPerWeek}× ` : '';
  return cut(`${r.name} (${times}${cadenceText[r.cadence]})`);
}

/**
 * Expands the routines over the range. `checks` holds the stored checks, `skipped` `<routine id>:<period start>` keys.
 * A times-per-week routine has one check per day and is done once its week holds enough of them, as everywhere in the
 * app (#530). The result is in date order, routines in the given order within a day, at most 200 items.
 */
export function expandRoutines(
  routines: RoutineRow[],
  range: { from: string; to: string },
  anchor: string,
  marks: { checks: StatsCheck[]; skipped: Set<string> },
): ScheduleItem[] {
  const items: ScheduleItem[] = [];
  const isChecked = checkLookup(marks.checks);
  for (let date = range.from; date <= range.to; date = addDays(date, 1)) {
    for (const r of routines) {
      const period = periodFor(r.cadence, date, anchor);
      // A period item is dated at the first day of the period inside the range.
      const first = period.start < range.from ? range.from : period.start;
      if (date !== first) continue;
      if (r.cadence === 'daily' && r.weekdays && !r.weekdays.includes(weekdayOf(date))) continue;
      const key = `${r.id}:${period.start}`;
      items.push({
        id: `routine-${key}`,
        kind: kindOf(r.category),
        title: titleOf(r),
        start: date,
        minutes: null,
        fixed: false,
        status: isChecked(r, period) ? 'done' : marks.skipped.has(key) ? 'skipped' : 'planned',
        path: '/routines',
      });
      if (items.length === maxItems) return items;
    }
  }
  return items;
}

export async function scheduleItems(db: Db, range: { from: string; to: string }) {
  // Read only: without a stored anchor (no routine used yet) the range start stands in, and nothing is written.
  const anchorRow = await db.query<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = $1',
    [anchorSettingKey],
  );
  const anchor = anchorRow.rows[0]?.value ?? range.from;
  const routines = await db.query<RoutineRow>(
    `SELECT id::int AS id, name, cadence, category, weekdays, times_per_week AS "timesPerWeek"
     FROM routines WHERE archived_at IS NULL ORDER BY cadence, sort_order, id`,
  );
  // A 12-week period that started before the range still counts its check, and a week that ends after the range still
  // counts the checks of its last days.
  const marks = await db.query<{ routineId: number; periodStart: string; skipped: boolean }>(
    `SELECT routine_id::int AS "routineId", period_start::text AS "periodStart", false AS skipped
       FROM routine_checks WHERE period_start BETWEEN $1::date AND $2::date
     UNION ALL
     SELECT routine_id::int, period_start::text, true
       FROM routine_skips WHERE period_start BETWEEN $1::date AND $2::date`,
    [addDays(range.from, -83), addDays(range.to, 6)],
  );
  const checks = marks.rows.filter((m) => !m.skipped);
  const skipped = new Set(
    marks.rows.filter((m) => m.skipped).map((m) => `${m.routineId}:${m.periodStart}`),
  );
  return { items: expandRoutines(routines.rows, range, anchor, { checks, skipped }) };
}
