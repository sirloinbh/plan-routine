import { z } from 'zod/v4';

import { cadences } from './periods.js';
import { badRequest, noNul, nulMessage } from './request-input.js';

export const routineCategories = [
  'wake',
  'exercise',
  'diet',
  'housework',
  'care',
  'study',
  'reading',
] as const;

export const routineCategoryLabels: Record<(typeof routineCategories)[number], string> = {
  wake: 'Wake-up',
  exercise: 'Exercise',
  diet: 'Diet',
  housework: 'Housework',
  care: 'Self-care',
  study: 'Study',
  reading: 'Reading',
};

const amountMessage = 'Amount must be a number from 0 to 999999999';
const maxAmount = 999_999_999;

// An amount recorded on a check, in the routine's unit. 0 is allowed ("tried, did none").
export const checkAmount = z
  .number({ error: amountMessage })
  .min(0, amountMessage)
  .max(maxAmount, amountMessage);

export const routineUnit = z
  .string({ error: 'The unit must be text' })
  .trim()
  .refine((value) => value.length >= 1, 'Enter a unit, such as pages or minutes')
  .refine((value) => value.length <= 20, 'The unit must be 20 characters or fewer')
  .refine(noNul, nulMessage);

export const routineTarget = z
  .number({ error: 'The target must be a number above 0' })
  .gt(0, 'The target must be a number above 0')
  .max(maxAmount, 'The target must be a number above 0');

const weekdayMessage = 'Weekdays must be numbers from 0 to 6';

export const routineCadence = z.enum(cadences, {
  error: 'Routine cadence must be daily, weekly, four-week, or twelve-week',
});

export const routineCategory = z.enum(routineCategories, {
  error: 'Invalid daily routine category',
});

// Not .min()/.max(): those also run on a non-string with a length and add a second message.
export const routineName = z
  .string({
    error: (issue) =>
      issue.input === undefined ? 'Enter a routine name' : 'The routine name must be text',
  })
  .trim()
  .refine((value) => value.length >= 1, 'Enter a routine name')
  .refine((value) => value.length <= 100, 'The routine name must be 100 characters or fewer')
  .refine(noNul, nulMessage);

export const routineWeekdays = z.array(
  z
    .number({ error: weekdayMessage })
    .int(weekdayMessage)
    .min(0, weekdayMessage)
    .max(6, weekdayMessage),
  { error: weekdayMessage },
);

export const routineTimesPerWeek = z
  .number({ error: 'Times per week must be a number from 2 to 7' })
  .int('Times per week must be a number from 2 to 7')
  .min(2, 'Times per week must be a number from 2 to 7')
  .max(7, 'Times per week must be a number from 2 to 7');

// Mirrors the routines table checks so bad input fails with an English message before the DB.
export const routineInput = z
  .object(
    {
      name: routineName,
      cadence: routineCadence,
      category: routineCategory.nullish(),
      // Daily routines only: the days of the week it applies to (0 = Sunday ... 6 = Saturday).
      weekdays: routineWeekdays.nullish(),
      // An optional unit ("pages") and target amount; checks of the routine can then carry an amount (#246).
      unit: routineUnit.nullish(),
      targetAmount: routineTarget.nullish(),
      // Weekly routines only: how many days of the week it is done on (2 to 7).
      timesPerWeek: routineTimesPerWeek.nullish(),
    },
    badRequest,
  )
  .superRefine((value, ctx) => {
    if (value.cadence === 'daily' && !value.category)
      ctx.addIssue({
        code: 'custom',
        path: ['category'],
        message: 'Choose a category for a daily routine',
      });
    if (value.weekdays) {
      if (value.cadence !== 'daily')
        ctx.addIssue({
          code: 'custom',
          path: ['weekdays'],
          message: 'Only daily routines can have weekdays',
        });
      else if (value.weekdays.length === 0)
        ctx.addIssue({
          code: 'custom',
          path: ['weekdays'],
          message: 'Choose at least one weekday',
        });
    }
    if (value.targetAmount && !value.unit)
      ctx.addIssue({
        code: 'custom',
        path: ['targetAmount'],
        message: 'Enter a unit for the target',
      });
    if (value.timesPerWeek && value.cadence !== 'weekly')
      ctx.addIssue({
        code: 'custom',
        path: ['timesPerWeek'],
        message: 'Only weekly routines can have times per week',
      });
    if (value.cadence !== 'daily' && value.category)
      ctx.addIssue({
        code: 'custom',
        path: ['category'],
        message: 'Only daily routines can have a category',
      });
  });

export const weekdayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** Sorted and without duplicates; every day of the week means no restriction (null). */
export function normalizeWeekdays(weekdays: number[] | null | undefined) {
  if (!weekdays) return null;
  const sorted = [...new Set(weekdays)].sort((a, b) => a - b);
  return sorted.length === 7 ? null : sorted;
}

export { anchorSettingKey, routineAnchorDate } from './data/routines.js';
