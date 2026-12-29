import { z } from 'zod/v4';

import { cadences, planHorizons } from './periods.js';
import { planStatuses } from './plan-routes.js';

// What the routes send, as Zod schemas for the `response` entries of openapi.ts. The route tests check real answers
// against them (expectResponse), so a renamed or dropped field fails a test and does not reach a screen first (#554).

const id = z.number().int();
const date = z.iso.date();
const count = z.number().int().min(0);
const text = z.string().nullable();
const period = z.object({ start: date, end: date });
const tally = { checked: count, total: count };

export const deletedAnswer = z.object({ id });

/** One routine as every routine list sends it (`routineColumns` in data/routines.ts). */
const routineFields = {
  id,
  name: z.string(),
  cadence: z.enum(cadences),
  category: text,
  sortOrder: z.number().int(),
  projectLinkId: id.nullable(),
  weekdays: z.array(z.number().int().min(0).max(6)).nullable(),
  timesPerWeek: z.number().int().nullable(),
  unit: text,
  targetAmount: z.number().nullable(),
};

export const checklistAnswer = z.object({
  date,
  today: date,
  previousDate: date.nullable(),
  nextDate: date.nullable(),
  period,
  remainingDays: count,
  endsSoon: z.boolean(),
  items: z.array(
    z.object({
      ...routineFields,
      checked: z.boolean(),
      amount: z.number().nullable(),
      weekChecks: count.nullable(),
      skipped: z.boolean(),
      skipReason: text,
      linkName: text,
      linkUrl: text,
    }),
  ),
});
/** `amount` is there only when the request set or cleared it. */
export const checkAnswer = z.object({
  routineId: id,
  date,
  period,
  checked: z.boolean(),
  amount: z.number().nullable().optional(),
});
export const skipAnswer = z.object({
  routineId: id,
  date,
  period,
  skipped: z.boolean(),
  reason: text,
});

const diaryEntry = z.object({
  date,
  body: text,
  goodNote: text,
  regretNote: text,
  tomorrowNote: text,
  mood: z.number().int().nullable(),
  energy: z.number().int().nullable(),
});

const month = z.string().regex(/^\d{4}-\d{2}$/);
export const recordMonthAnswer = z.object({
  today: date,
  month,
  previousMonth: month.nullable(),
  nextMonth: month.nullable(),
  days: z.array(z.object({ date, ...tally, hasDiary: z.boolean() })),
});
export const recordDayAnswer = z.object({
  date,
  today: date,
  progress: z.object(tally),
  routines: z.array(
    z.object({
      id,
      name: z.string(),
      cadence: z.enum(cadences),
      category: text,
      sortOrder: z.number().int(),
      archived: z.boolean(),
      checked: z.boolean(),
      unit: text,
      amount: z.number().nullable(),
      skipped: z.boolean(),
      skipReason: text,
    }),
  ),
  diary: diaryEntry.nullable(),
});

const periodTally = z.object({ start: date, end: date, ...tally });
const monthTally = z.object({ month, ...periodTally.shape });
const amountTotal = z.object({ start: date, end: date, total: z.number(), dueDays: count });
const streak = z.object({ current: count, best: count });
export const statsAnswer = z.object({
  today: date,
  daily: z.object({ weeks: z.array(periodTally), months: z.array(monthTally) }),
  weekly: z.array(periodTally),
  fourWeek: z.array(periodTally),
  twelveWeek: z.array(periodTally),
  trend: z.object({ weeks: z.array(periodTally), fourWeeks: z.array(periodTally) }),
  dayStreak: streak,
  items: z.array(
    z.object({
      id,
      name: z.string(),
      cadence: z.enum(cadences),
      category: text,
      sortOrder: z.number().int(),
      archived: z.boolean(),
      ...tally,
      streak,
      unit: text,
      targetAmount: z.number().nullable(),
      amountTotals: z
        .object({ weeks: z.array(amountTotal), fourWeeks: z.array(amountTotal) })
        .nullable(),
      periods: z.array(
        z.object({
          start: date,
          end: date,
          status: z.enum(['done', 'missed', 'skipped', 'open', 'none']),
        }),
      ),
    }),
  ),
});

const reviewNotes = z.object({ wentWell: text, toChange: text });
export const weeklyReviewAnswer = z.object({
  today: date,
  week: period,
  previousWeek: date.nullable(),
  nextWeek: date.nullable(),
  rate: z.object(tally),
  mostMissed: z.array(
    z.object({
      id,
      name: z.string(),
      cadence: z.enum(cadences),
      missed: count,
      total: count,
    }),
  ),
  notes: reviewNotes,
});
export const weeklyReviewNotesAnswer = z.object({ notes: reviewNotes });

const goal = z.object({
  id,
  periodStart: date,
  title: z.string(),
  achieved: z.boolean().nullable(),
  reviewNote: text,
  reviewedAt: z.iso.datetime().nullable(),
});
const goalRoutines = z.array(z.object({ id, name: z.string() }));
export const goalsAnswer = z.object({
  today: date,
  remainingWeeks: count,
  current: z.object({
    period,
    goals: z.array(z.object({ ...goal.shape, routines: goalRoutines })),
  }),
  past: z.array(z.object({ period, goals: z.array(goal) })),
});
export const goalAnswer = z.object({ goal });
export const goalReviewsAnswer = z.object({ goals: z.array(goal) });
export const goalRoutinesAnswer = z.object({ routines: goalRoutines });

const plan = z.object({
  id,
  horizon: z.enum(planHorizons),
  periodStart: date,
  periodEnd: date,
  title: z.string(),
  description: text,
  sortOrder: z.number().int(),
  status: z.enum(planStatuses),
});
export const plansAnswer = z.object({
  horizon: z.enum(planHorizons),
  period,
  plans: z.array(plan),
});
export const planAnswer = z.object({ plan });
