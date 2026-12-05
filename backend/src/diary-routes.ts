import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { entryColumns, findDiaryEntry, listDiaryRoutines, saveDiaryEntry } from './data/diary.js';
import { addDays, calendarDate } from './periods.js';
import { badRequest, fromEarliestDate, noNul, nulMessage, requestBody } from './request-input.js';
import { HttpError } from './standard/http.js';

// Past days have no limit (confirmed on issue #9), but PostgreSQL has no year 0000, so the range
// needs a floor. A floor this early is out of the way of any real diary.
const earliestDate = '2000-01-01';

// Other modules still import it from here.
export { entryColumns };

export const diaryQuery = z.object({ date: calendarDate.optional() });
const diaryParams = z.object({ date: calendarDate });

// Not .min()/.max(): those also run on a non-string with a length and add a second message.
// A blank note is the same as no note.
const diaryNote = (label: string) =>
  z
    .string({ error: `${label} must be text` })
    .trim()
    .refine((value) => value.length <= 1000, `${label} must be 1000 characters or fewer`)
    .refine(noNul, nulMessage)
    .nullish()
    .transform((value) => value || null);

// A score is a whole number from 1 to 5, or none. Checked in steps so each case has its own message.
const diaryScore = (label: string) =>
  z
    .number({ error: `${label} must be a number from 1 to 5` })
    .refine(Number.isInteger, `${label} must be a whole number from 1 to 5`)
    .refine((value) => value >= 1 && value <= 5, `${label} must be from 1 to 5`)
    .nullish()
    .transform((value) => value ?? null);

export const diaryInput = z.object(
  {
    body: z
      .string({
        error: (issue) =>
          issue.input === undefined ? 'Enter the diary entry' : 'The diary entry must be text',
      })
      .trim()
      .refine((value) => value.length >= 1, 'Enter the diary entry')
      .refine((value) => value.length <= 5000, 'The diary entry must be 5000 characters or fewer')
      .refine(noNul, nulMessage),
    goodNote: diaryNote('Good points'),
    regretNote: diaryNote('Regrets'),
    tomorrowNote: diaryNote("Tomorrow's tasks"),
    mood: diaryScore('Mood'),
    energy: diaryScore('Energy'),
  },
  badRequest,
);

// ISO dates compare correctly as strings.
function dateRangeError(date: string, today: string) {
  if (date > today) return 'A diary entry cannot be written for a future date';
  if (date < earliestDate) return `Diary entries can only be written ${fromEarliestDate}`;
  return null;
}

export function diaryRoutes(pool: Pool, today: () => string) {
  const router = Router();

  router.get('/', async (req, res) => {
    const { date } = diaryQuery.parse(req.query);
    const current = today();
    const target = date ?? current;
    const rangeError = dateRangeError(target, current);
    if (rangeError) throw new HttpError(400, rangeError);
    const entry = await findDiaryEntry(pool, target);
    const routines = await listDiaryRoutines(pool, target);
    const neighbour = (days: number) => {
      const other = addDays(target, days);
      return dateRangeError(other, current) ? null : other;
    };
    // A routine skipped that day (#243) is left out of the total, as on the records page and the stats.
    const counted = routines.filter((routine) => !routine.skipped);
    res.json({
      date: target,
      today: current,
      previousDate: neighbour(-1),
      nextDate: neighbour(1),
      progress: {
        checked: counted.filter((routine) => routine.checked).length,
        total: counted.length,
      },
      routines: routines,
      entry: entry ?? null,
    });
  });

  // One entry per day: saving a day that already has one replaces it.
  router.put('/:date', async (req, res) => {
    const { date } = diaryParams.parse(req.params);
    const rangeError = dateRangeError(date, today());
    if (rangeError) throw new HttpError(400, rangeError);
    const input = diaryInput.parse(requestBody(req.body));
    res.json({ entry: await saveDiaryEntry(pool, date, input) });
  });

  return router;
}
