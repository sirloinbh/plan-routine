import { Router } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod/v4';

import {
  deleteGoal,
  goalNotFound,
  type GoalRow,
  insertGoal,
  listGoalsUpTo,
  listLinkedRoutines,
  lockCurrentGoal,
  lockGoalPeriods,
  refuseUnchangedGoal,
  replaceGoalRoutines,
  saveGoalReviews,
  updateGoalTitle,
} from './data/goals.js';
import { bodyId, pathId } from './ids.js';
import { daysBetween, periodFor } from './periods.js';
import { badRequest, noNul, nulMessage, requestBody } from './request-input.js';
import { routineAnchorDate } from './routines.js';
import { HttpError } from './standard/http.js';
import { inTransaction } from './transaction.js';

const goalIdMessage = 'Invalid goal ID';
const idParam = z.object({ id: pathId(goalIdMessage) });
// Not .min()/.max(): those also run on a non-string with a length and add a second message.
export const goalInput = z.object(
  {
    title: z
      .string({
        error: (issue) => (issue.input === undefined ? 'Enter a goal' : 'The goal must be text'),
      })
      .trim()
      .refine((value) => value.length >= 1, 'Enter a goal')
      .refine((value) => value.length <= 200, 'The goal must be 200 characters or fewer')
      .refine(noNul, nulMessage),
  },
  badRequest,
);
// Far above any real period. Keep .max() first: zod 4.6.7 uses only leading length checks to refuse
// an oversized array before reading its elements (GHSA-mrhx-c7xc-m3w5).
const maxReviews = 1000;
export const reviewsInput = z.object(
  {
    reviews: z
      .array(
        z.object(
          {
            id: bodyId(goalIdMessage),
            achieved: z.boolean({ error: 'Invalid achieved value' }).nullable(),
            // A blank note is the same as no note.
            note: z
              .string({ error: 'The note must be text' })
              .trim()
              .refine((value) => value.length <= 1000, 'The note must be 1000 characters or fewer')
              .refine(noNul, nulMessage)
              .nullish()
              .transform((value) => value || null),
          },
          { error: 'Invalid review content' },
        ),
        { error: 'There are no goals to review' },
      )
      .max(maxReviews, `You can review at most ${maxReviews} goals at a time`)
      .refine((reviews) => reviews.length >= 1, 'There are no goals to review')
      .refine(
        (reviews) => new Set(reviews.map((review) => review.id)).size === reviews.length,
        'The same goal cannot be reviewed twice',
      ),
  },
  badRequest,
);

const routineIdMessage = 'Invalid routine ID';
const maxLinks = 200;
export const routineLinksInput = z.object(
  {
    routineIds: z
      .array(bodyId(routineIdMessage), {
        error: 'Invalid list of routines to link',
      })
      .max(maxLinks, `A goal can link at most ${maxLinks} routines`)
      .refine((ids) => new Set(ids).size === ids.length, 'The same routine cannot be linked twice'),
  },
  badRequest,
);

export function goalRoutes(pool: Pool, today: () => string) {
  const router = Router();

  const currentPeriod = async (db: Pool | PoolClient) => {
    const current = today();
    const anchorDate = await routineAnchorDate(db, current);
    return { current, anchorDate, period: periodFor('twelve_week', current, anchorDate) };
  };

  router.get('/', async (_req, res) => {
    const { current, anchorDate, period } = await currentPeriod(pool);
    const rows = await listGoalsUpTo(pool, period.start);
    const currentGoals = rows.filter((row) => row.periodStart === period.start);
    const links = await listLinkedRoutines(
      pool,
      currentGoals.map((row) => row.id),
    );
    // Rows arrive newest period first, so a Map keeps past periods in that order.
    const past = new Map<string, GoalRow[]>();
    for (const row of rows)
      if (row.periodStart !== period.start)
        past.set(row.periodStart, [...(past.get(row.periodStart) ?? []), row]);
    res.json({
      today: current,
      // Counts the week in progress, so the last week reads as 1 rather than 0.
      remainingWeeks: Math.ceil((daysBetween(current, period.end) + 1) / 7),
      current: {
        period,
        goals: currentGoals.map((row) => ({
          ...row,
          routines: links
            .filter((link) => link.goalId === row.id)
            .map(({ id, name }) => ({ id, name })),
        })),
      },
      past: [...past].map(([start, goals]) => ({
        period: periodFor('twelve_week', start, anchorDate),
        goals,
      })),
    });
  });

  // First use and the new goal commit together; the server decides which period it belongs to.
  router.post('/', async (req, res) => {
    const { title } = goalInput.parse(requestBody(req.body));
    const reply = await inTransaction(pool, async (client) => {
      const { period } = await currentPeriod(client);
      return { status: 201, body: { goal: await insertGoal(client, period.start, title) } };
    });
    res.status(reply.status).json(reply.body);
  });

  router.patch('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { title } = goalInput.parse(requestBody(req.body));
    const { period } = await currentPeriod(pool);
    const goal = await updateGoalTitle(pool, id, period.start, title);
    if (!goal) return refuseUnchangedGoal(pool, id);
    res.json({ goal });
  });

  // Replaces the goal's links in one step, so a failure leaves the earlier ones as they were.
  router.put('/:id/routines', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { routineIds } = routineLinksInput.parse(requestBody(req.body));
    const reply = await inTransaction(pool, async (client) => {
      const { period } = await currentPeriod(client);
      if (!(await lockCurrentGoal(client, id, period.start))) {
        // On this connection: waiting for another while holding it could stall every request.
        return refuseUnchangedGoal(client, id);
      }
      await replaceGoalRoutines(client, id, routineIds);
      const rows = await listLinkedRoutines(client, [id]);
      return {
        status: 200,
        body: { routines: rows.map((row) => ({ id: row.id, name: row.name })) },
      };
    });
    res.status(reply.status).json(reply.body);
  });

  router.delete('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { period } = await currentPeriod(pool);
    if (!(await deleteGoal(pool, id, period.start))) return refuseUnchangedGoal(pool, id);
    res.json({ id });
  });

  // All of a period's reviews save together: one bad goal cancels the whole request.
  router.put('/reviews', async (req, res) => {
    const { reviews } = reviewsInput.parse(requestBody(req.body));
    const reply = await inTransaction(pool, async (client) => {
      const { period } = await currentPeriod(client);
      const ids = reviews.map((review) => review.id);
      const found = await lockGoalPeriods(client, ids);
      if (found.length !== ids.length) throw new HttpError(404, goalNotFound);
      if (found.some((row) => row.periodStart >= period.start)) {
        throw new HttpError(400, 'Goals of a period that has not ended cannot be reviewed');
      }
      return { status: 200, body: { goals: await saveGoalReviews(client, reviews) } };
    });
    res.status(reply.status).json(reply.body);
  });

  return router;
}
