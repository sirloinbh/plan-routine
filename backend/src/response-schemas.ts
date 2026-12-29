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

const routine = z.object(routineFields);
export const routineAnswer = z.object({ routine });
export const routinesAnswer = z.object({ routines: z.array(routine) });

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

export const diaryDayAnswer = z.object({
  date,
  today: date,
  previousDate: date.nullable(),
  nextDate: date.nullable(),
  progress: z.object(tally),
  routines: z.array(
    z.object({
      id,
      name: z.string(),
      category: text,
      checked: z.boolean(),
      skipped: z.boolean(),
      skipReason: text,
    }),
  ),
  entry: diaryEntry.nullable(),
});
export const diaryEntryAnswer = z.object({ entry: diaryEntry });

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

const mandalart = z.object({
  id,
  title: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const mandalartsAnswer = z.object({
  mandalarts: z.array(z.object({ ...mandalart.shape, filledCount: count })),
});
/** `cells[block][position]`, 9 by 9. */
export const mandalartAnswer = z.object({
  mandalart: z.object({
    ...mandalart.shape,
    cells: z.array(z.array(z.string()).length(9)).length(9),
  }),
});

const projectLink = z.object({ id, name: z.string(), url: z.string() });
export const projectLinkAnswer = z.object({ project: projectLink });
export const projectLinksAnswer = z.object({ projects: z.array(projectLink) });

export const searchAnswer = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      href: z.string(),
      kind: z.literal('content'),
      snippet: z.string(),
    }),
  ),
});

const score = z.number().min(1).max(5).nullable();
export const moodStatsAnswer = z.object({
  today: date,
  weeks: z.array(
    z.object({
      ...periodTally.shape,
      mood: score,
      energy: score,
      moodDays: count,
      energyDays: count,
    }),
  ),
});

export const pushKeyAnswer = z.object({ enabled: z.boolean(), publicKey: text });
export const reminderAnswer = z.object({
  pushEnabled: z.boolean(),
  reminderOn: z.boolean(),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/),
  subscriptionCount: count,
});
export const subscriptionAnswer = z.object({ subscribed: z.boolean(), subscriptionCount: count });
export const unsubscribedAnswer = z.object({ removed: count, subscriptionCount: count });
export const pushTestAnswer = z.object({ sent: count, removed: count, failed: count });

/** The rows are the tables' own columns, which each migration may change, so only the frame is described. */
export const exportAnswer = z.object({
  version: z.number().int(),
  exportedOn: date,
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});
export const importAnswer = z.object({
  restored: z.record(z.string(), count),
  kept: z.array(z.string()),
});

/** What the shared sign-in client answers (`User` in @sirloinbh/auth-client). */
export const meAnswer = z.object({
  user: z.object({
    id: z.string(),
    email: text,
    name: text,
    image: text,
    role: z.enum(['owner', 'user']),
    plan: z.string(),
    timeZone: z.string(),
    locale: z.string(),
    consentVersion: text,
  }),
});

export const healthAnswer = z.object({
  ok: z.literal(true),
  service: z.literal('plan-routine'),
  today: date,
  commit: text,
});
export const periodsAnswer = z.object({
  date,
  anchorDate: date,
  periods: z.object({ daily: period, weekly: period, four_week: period, twelve_week: period }),
});
export const settingsAnswer = z.object({
  settings: z.object({
    timeZone: z.string(),
    weightUnit: z.enum(['kg', 'lb']),
    currency: z.string(),
  }),
  saved: z.boolean(),
});
const activity = z.iso.datetime().nullable();
export const mySummaryAnswer = z.object({
  app: z.literal('plan-routine'),
  generatedAt: z.iso.datetime(),
  total: count,
  lastActivityAt: activity,
  tables: z.array(z.object({ table: z.string(), count, lastActivityAt: activity })),
});
