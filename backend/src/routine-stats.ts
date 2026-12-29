import {
  addDays,
  type Cadence,
  type Period,
  periodFor,
  shiftMonth,
  weekdayOf,
  weekStart,
} from './periods.js';

export type StatsRoutine = {
  id: number;
  name: string;
  cadence: Cadence;
  category: string | null;
  sortOrder: number;
  /** YYYY-MM-DD in the service time zone. */
  createdOn: string;
  archivedOn: string | null;
  /** Daily routines on chosen days only (0 = Sunday ... 6 = Saturday); null is every day (#245). */
  weekdays?: number[] | null;
  /** Weekly routines done on this many days of the week (2 to 7); null is one check per week (#245). */
  timesPerWeek?: number | null;
  /** The unit of the amounts recorded on its checks, and the target (only shown), #246. */
  unit?: string | null;
  targetAmount?: number | null;
};
export type StatsCheck = {
  routineId: number;
  periodStart: string;
  amount?: number | null;
  /** How many stored checks this row stands for (default 1); older history is grouped per period (#403). */
  count?: number;
};
export type StatsSkip = StatsCheck;

/** `skipped`: left out on purpose (#243); it counts neither as done nor as missed. */
export type PeriodStatus = 'done' | 'missed' | 'skipped' | 'open' | 'none';
export type Tally = { checked: number; total: number };
type PeriodTally = Period & Tally;

// How far back each list reaches (confirmed on issue #11).
const dailyHistoryDays = 14;
const dailyWeeks = 8;
const dailyMonths = 6;
const recentPeriods: Record<Exclude<Cadence, 'daily'>, number> = {
  weekly: 8,
  four_week: 6,
  twelve_week: 4,
};

// Trend lengths (confirmed on issue #244): 12 weeks and 6 four-week periods.
const trendWeeks = 12;
// Amount totals per week and per four-week period (#246).
const amountWeeks = 8;
const amountFourWeeks = 6;
const trendFourWeeks = 6;

// The same rule as "routines of that day" on the records page (data/day-records.ts), for any period: a
// check always counts; otherwise the routine must have been there through the end of the period.
// A period still running is not a miss yet, so it counts only once done. A skipped period (checked and
// skipped never both hold) is shown as skipped and left out of both counts.
export function periodStatus(
  routine: Pick<StatsRoutine, 'createdOn' | 'archivedOn' | 'weekdays'>,
  period: Period,
  checked: boolean,
  today: string,
  skipped = false,
): PeriodStatus {
  if (checked) return 'done';
  if (skipped) return 'skipped';
  // A day the routine does not apply to is not a miss, and not counted (#245).
  if (
    routine.weekdays &&
    period.start === period.end &&
    !routine.weekdays.includes(weekdayOf(period.start))
  )
    return 'none';
  if (routine.createdOn > period.end) return 'none';
  if (routine.archivedOn && routine.archivedOn <= period.end) return 'none';
  return period.end >= today ? 'open' : 'missed';
}

/**
 * Whether a routine's period is checked. An N-per-week routine stores one check per day, and is done
 * once the period holds N of them; every other routine has one check at the period's start (#245).
 */
export function checkLookup(checks: StatsCheck[]) {
  const keys = new Set(checks.map((check) => `${check.routineId}/${check.periodStart}`));
  const dates = new Map<number, StatsCheck[]>();
  for (const check of checks)
    dates.set(check.routineId, [...(dates.get(check.routineId) ?? []), check]);
  return (routine: Pick<StatsRoutine, 'id' | 'timesPerWeek'>, period: Period) =>
    routine.timesPerWeek
      ? (dates.get(routine.id) ?? [])
          .filter(({ periodStart }) => periodStart >= period.start && periodStart <= period.end)
          .reduce((sum, { count }) => sum + (count ?? 1), 0) >= routine.timesPerWeek
      : keys.has(`${routine.id}/${period.start}`);
}

function addStatus(tally: Tally, status: PeriodStatus) {
  if (status === 'done') tally.checked += 1;
  if (status === 'done' || status === 'missed') tally.total += 1;
}

// Newest first, the period holding today included.
function previousPeriods(
  cadence: Exclude<Cadence, 'daily'>,
  today: string,
  anchorDate: string,
  count: number,
) {
  const periods: Period[] = [periodFor(cadence, today, anchorDate)];
  while (periods.length < count)
    periods.push(periodFor(cadence, addDays(periods.at(-1)?.start ?? today, -1), anchorDate));
  return periods;
}

/**
 * The first day any list in the stats reaches back to, on a week boundary. Rows from this day on are read
 * in full; older rows only feed the streaks (#403).
 */
export function statsWindowStart(today: string, anchorDate: string) {
  const thisWeek = weekStart(today);
  const starts = [
    addDays(today, 1 - dailyHistoryDays),
    addDays(thisWeek, -7 * Math.max(dailyWeeks, trendWeeks, amountWeeks)),
    `${shiftMonth(today.slice(0, 7), 1 - dailyMonths)}-01`,
  ];
  for (const [cadence, count] of [
    ['weekly', recentPeriods.weekly],
    ['four_week', Math.max(recentPeriods.four_week, trendFourWeeks, amountFourWeeks)],
    ['twelve_week', recentPeriods.twelve_week],
  ] as const)
    starts.push(previousPeriods(cadence, today, anchorDate, count).at(-1)!.start);
  return weekStart(starts.reduce((first, start) => (start < first ? start : first)));
}

export function buildStats(input: {
  today: string;
  anchorDate: string;
  routines: StatsRoutine[];
  /** Everything from `statsWindowStart` on, or all rows when `older*` is not given. */
  checks: StatsCheck[];
  skips?: StatsSkip[];
  /** Rows before the window, without amounts and grouped per period; they only matter for streaks. */
  olderChecks?: StatsCheck[];
  olderSkips?: StatsSkip[];
}) {
  const { today, anchorDate, routines, checks, skips = [] } = input;
  const allChecks = [...(input.olderChecks ?? []), ...checks];
  const allSkips = [...(input.olderSkips ?? []), ...skips];
  const keyOf = (entry: StatsCheck) => `${entry.routineId}/${entry.periodStart}`;
  const isChecked = checkLookup(allChecks);
  const skippedKeys = new Set(allSkips.map(keyOf));
  const statusOf = (routine: StatsRoutine, period: Period) => {
    const key = `${routine.id}/${period.start}`;
    return periodStatus(routine, period, isChecked(routine, period), today, skippedKeys.has(key));
  };
  const byCadence = (cadence: Cadence) => routines.filter((routine) => routine.cadence === cadence);
  const days = (start: string, end: string) => {
    const dates: string[] = [];
    const last = end < today ? end : today;
    for (let date = start; date <= last; date = addDays(date, 1)) dates.push(date);
    return dates;
  };
  // A daily routine's own period is one day, so a longer span sums its days.
  const dailyTally = (start: string, end: string): PeriodTally => {
    const tally = { start, end, checked: 0, total: 0 };
    for (const date of days(start, end))
      for (const routine of byCadence('daily'))
        addStatus(tally, statusOf(routine, { start: date, end: date }));
    return tally;
  };

  const thisWeek = weekStart(today);
  const dailyWeeksList = Array.from({ length: dailyWeeks }, (_, index) => {
    const start = addDays(thisWeek, -7 * index);
    return dailyTally(start, addDays(start, 6));
  });
  const thisMonth = today.slice(0, 7);
  const dailyMonthsList = Array.from({ length: dailyMonths }, (_, index) => {
    const month = shiftMonth(thisMonth, -index);
    const start = `${month}-01`;
    return { month, ...dailyTally(start, addDays(`${shiftMonth(month, 1)}-01`, -1)) };
  });

  const periodsFor: Record<Exclude<Cadence, 'daily'>, Period[]> = {
    weekly: previousPeriods('weekly', today, anchorDate, recentPeriods.weekly),
    four_week: previousPeriods('four_week', today, anchorDate, recentPeriods.four_week),
    twelve_week: previousPeriods('twelve_week', today, anchorDate, recentPeriods.twelve_week),
  };
  const groupTally = (cadence: Exclude<Cadence, 'daily'>) =>
    periodsFor[cadence].map((period) => {
      const tally = { ...period, checked: 0, total: 0 };
      for (const routine of byCadence(cadence)) addStatus(tally, statusOf(routine, period));
      return tally;
    });

  // Completion trend over all daily and weekly routines (and, per four-week period, four-week routines):
  // a daily routine counts per day, a weekly one per week, so a week's rate is the weekly review's rate.
  const trendTally = (period: Period, cadences: Cadence[]): PeriodTally => {
    const tally = { ...period, checked: 0, total: 0 };
    if (cadences.includes('daily')) {
      const daily = dailyTally(period.start, period.end);
      tally.checked += daily.checked;
      tally.total += daily.total;
    }
    if (cadences.includes('weekly'))
      for (let start = period.start; start <= period.end; start = addDays(start, 7))
        for (const routine of byCadence('weekly'))
          addStatus(tally, statusOf(routine, { start, end: addDays(start, 6) }));
    if (cadences.includes('four_week'))
      for (const routine of byCadence('four_week')) addStatus(tally, statusOf(routine, period));
    return tally;
  };
  const trend = {
    weeks: Array.from({ length: trendWeeks }, (_, index) => {
      const start = addDays(thisWeek, -7 * index);
      return trendTally({ start, end: addDays(start, 6) }, ['daily', 'weekly']);
    }),
    fourWeeks: previousPeriods('four_week', today, anchorDate, trendFourWeeks).map((period) =>
      trendTally(period, ['daily', 'weekly', 'four_week']),
    ),
  };

  // Streaks count periods of the routine's own cadence, oldest to newest, from its first record. Done adds
  // one, a miss resets, and skipped, not-applicable and the still-open period change nothing (#244). The
  // open period therefore never breaks a streak, and adds to it once done.
  const firstRecord = new Map<number, string>();
  for (const { routineId, periodStart } of [...allChecks, ...allSkips])
    if (periodStart < (firstRecord.get(routineId) ?? '9999-12-31'))
      firstRecord.set(routineId, periodStart);
  const streakOf = (routine: StatsRoutine) => {
    const first = firstRecord.get(routine.id);
    const from = first && first < routine.createdOn ? first : routine.createdOn;
    let current = 0;
    let best = 0;
    for (
      let period = periodFor(routine.cadence, from, anchorDate);
      period.start <= today;
      period = periodFor(routine.cadence, addDays(period.end, 1), anchorDate)
    ) {
      const status = statusOf(routine, period);
      if (status === 'done') best = Math.max(best, (current += 1));
      else if (status === 'missed') current = 0;
    }
    return { current, best };
  };

  // #410 Days in a row on which every daily routine that applied was done (the Today page's streak). A day with a
  // missed routine resets it; a day with nothing but skipped or not-applicable routines, and today while some routine
  // is still open, change nothing, so an unfinished today never breaks the streak and adds one once it is finished.
  const dayStreak = (() => {
    const daily = byCadence('daily');
    const starts = daily.map((routine) => {
      const first = firstRecord.get(routine.id);
      return first && first < routine.createdOn ? first : routine.createdOn;
    });
    let current = 0;
    let best = 0;
    if (starts.length === 0) return { current, best };
    for (
      let date = starts.reduce((a, b) => (a < b ? a : b));
      date <= today;
      date = addDays(date, 1)
    ) {
      const statuses = daily.map((routine) => statusOf(routine, { start: date, end: date }));
      if (statuses.includes('missed')) current = 0;
      else if (!statuses.includes('open') && statuses.includes('done'))
        best = Math.max(best, (current += 1));
    }
    return { current, best };
  })();

  // The days of a period a daily routine applies to, whole period, without the skipped ones: what its target is
  // multiplied by (#529). Other cadences have no target per period.
  const dueDays = (routine: StatsRoutine, period: Period) => {
    if (routine.cadence !== 'daily') return null;
    let due = 0;
    for (let date = period.start; date <= period.end; date = addDays(date, 1))
      if (
        (!routine.weekdays || routine.weekdays.includes(weekdayOf(date))) &&
        !skippedKeys.has(keyOf({ routineId: routine.id, periodStart: date }))
      )
        due += 1;
    return due;
  };
  // Totals of the amounts recorded on a routine's checks, for routines with a unit.
  const amountTotal = (routine: StatsRoutine, period: Period) => {
    let total = 0;
    for (const check of checks)
      if (
        check.routineId === routine.id &&
        check.periodStart >= period.start &&
        check.periodStart <= period.end
      )
        total += check.amount ?? 0;
    return { ...period, total, dueDays: dueDays(routine, period) };
  };
  const amountPeriods = {
    weeks: Array.from({ length: amountWeeks }, (_, index) => {
      const start = addDays(thisWeek, -7 * index);
      return { start, end: addDays(start, 6) };
    }),
    fourWeeks: previousPeriods('four_week', today, anchorDate, amountFourWeeks),
  };

  const dailyHistory = days(addDays(today, 1 - dailyHistoryDays), today)
    .reverse()
    .map((date) => ({ start: date, end: date }));
  const items = routines
    .map((routine) => {
      const periods = (
        routine.cadence === 'daily' ? dailyHistory : periodsFor[routine.cadence]
      ).map((period) => ({ ...period, status: statusOf(routine, period) }));
      const tally = { checked: 0, total: 0 };
      for (const { status } of periods) addStatus(tally, status);
      return {
        id: routine.id,
        name: routine.name,
        cadence: routine.cadence,
        category: routine.category,
        sortOrder: routine.sortOrder,
        archived: routine.archivedOn !== null,
        ...tally,
        streak: streakOf(routine),
        unit: routine.unit ?? null,
        targetAmount: routine.targetAmount ?? null,
        amountTotals: routine.unit
          ? {
              weeks: amountPeriods.weeks.map((period) => amountTotal(routine, period)),
              fourWeeks: amountPeriods.fourWeeks.map((period) => amountTotal(routine, period)),
            }
          : null,
        periods,
      };
    })
    // Long gone: an archived routine with nothing in the window has no story to tell here.
    .filter((item) => !item.archived || item.periods.some(({ status }) => status !== 'none'));

  return {
    today,
    daily: { weeks: dailyWeeksList, months: dailyMonthsList },
    weekly: groupTally('weekly'),
    fourWeek: groupTally('four_week'),
    twelveWeek: groupTally('twelve_week'),
    trend,
    dayStreak,
    items,
  };
}
