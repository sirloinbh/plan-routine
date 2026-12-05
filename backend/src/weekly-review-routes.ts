import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import {
  findReviewNotes,
  listReviewRoutines,
  listWeekChecks,
  listWeekSkips,
  saveReviewNotes,
} from './data/weekly-review.js';
import { addDays, calendarDate, weekStart } from './periods.js';
import { badRequest, noNul, nulMessage, requestBody } from './request-input.js';
import { HttpError } from './standard/http.js';
import { buildWeeklyReview } from './weekly-review.js';

// The first week is the one holding 2000-01-01 (it starts on 1999-12-26), so every day of it has a place.
const earliestWeek = weekStart('2000-01-01');
const noteLimit = 1000;

// A blank note is the same as no note. Not .min()/.max(): those also run on a non-string with a length.
const reviewNote = (label: string) =>
  z
    .string({ error: `${label} must be text` })
    .trim()
    .refine(
      (value) => value.length <= noteLimit,
      `${label} must be ${noteLimit} characters or fewer`,
    )
    .refine(noNul, nulMessage)
    .nullish()
    .transform((value) => value || null);

export const reviewQuery = z.object({ week: calendarDate.optional() });
const reviewParams = z.object({ week: calendarDate });
export const reviewInput = z.object(
  { wentWell: reviewNote('What went well'), toChange: reviewNote('What to change') },
  badRequest,
);

export function weeklyReviewRoutes(pool: Pool, today: () => string) {
  const router = Router();

  // The week holding `week` (this week when omitted). Weeks after this one cannot be reviewed yet.
  router.get('/', async (req, res) => {
    const { week } = reviewQuery.parse(req.query);
    const current = today();
    const thisWeek = weekStart(current);
    const start = weekStart(week ?? current);
    if (start < earliestWeek) throw new HttpError(400, `The week cannot be before ${earliestWeek}`);
    if (start > thisWeek)
      throw new HttpError(400, 'A week that has not started cannot be reviewed');
    const end = addDays(start, 6);
    const routines = await listReviewRoutines(pool);
    const checks = await listWeekChecks(pool, start, end);
    const skips = await listWeekSkips(pool, start, end);
    const notes = await findReviewNotes(pool, start);
    res.json({
      today: current,
      week: { start, end },
      previousWeek: start > earliestWeek ? addDays(start, -7) : null,
      nextWeek: start < thisWeek ? addDays(start, 7) : null,
      ...buildWeeklyReview({
        weekStart: start,
        today: current,
        routines: routines,
        checks: checks,
        skips: skips,
      }),
      notes: notes ?? { wentWell: null, toChange: null },
    });
  });

  router.put('/:week', async (req, res) => {
    const { week } = reviewParams.parse(req.params);
    const { wentWell, toChange } = reviewInput.parse(requestBody(req.body));
    if (weekStart(week) !== week) throw new HttpError(400, 'The week must start on a Sunday');
    if (week < earliestWeek) throw new HttpError(400, `The week cannot be before ${earliestWeek}`);
    if (week > weekStart(today()))
      throw new HttpError(400, 'A week that has not started cannot be reviewed');
    res.json({ notes: await saveReviewNotes(pool, week, { wentWell, toChange }) });
  });

  return router;
}
