import { type Request, type Response, Router } from 'express';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod/v4';

import {
  hasCheckInPeriod,
  isSkipped,
  listChecklist,
  lockRoutineForCheck,
  removeCheck,
  removeSkip,
  saveCheck,
  saveSkip,
} from './data/checks.js';
import { addDays, calendarDate, daysBetween, periodFor } from './periods.js';
import { badRequest, noNul, nulMessage, requestBody } from './request-input.js';
import { routineId, routineNotFound } from './routine-routes.js';
import { checkAmount, routineAnchorDate, routineCadence } from './routines.js';

// Checks can change for today and the seven days before it (confirmed on issue #5).
const editableDays = 7;
// A period's last 7 days, when unfinished four-week routines join the daily page (issue #7).
const endingDays = 7;
import { HttpError } from './standard/http.js';
import { inTransaction } from './transaction.js';

export const checklistQuery = z.object({
  cadence: routineCadence.default('daily'),
  date: calendarDate.optional(),
});
const checkParams = z.object({ id: routineId, date: calendarDate });

// A skip's optional reason: one line of at most 200 characters; blank means no reason.
export const skipReasonMaxLength = 200;
export const skipInput = z.object(
  {
    reason: z
      .string()
      .trim()
      .max(skipReasonMaxLength, `Reason must be at most ${skipReasonMaxLength} characters`)
      .refine(noNul, nulMessage)
      .nullish()
      .transform((value) => value || null),
  },
  badRequest,
);
// The body of a check: an optional amount in the routine's unit. Left out keeps the stored amount; null clears it.
export const checkInput = z.object({ amount: checkAmount.nullable().optional() }, badRequest);
const noUnit = 'This routine has no unit, so it cannot record an amount';
const skippedAlready = 'This period is skipped. Remove the skip before checking it';
const checkedAlready = 'This period is checked. Uncheck it before skipping it';

// ISO dates compare correctly as strings.
function dateRangeError(date: string, today: string) {
  if (date > today) return 'Future dates cannot be checked';
  if (date < addDays(today, -editableDays))
    return `You can only check today and the ${editableDays} days before it`;
  return null;
}

// Locks the active routine row (so a concurrent archive, check or skip of it waits, and a period is never
// both checked and skipped) and returns the period holding the date.
async function lockRoutinePeriod(client: PoolClient, id: number, date: string, current: string) {
  const target = await lockRoutineForCheck(client, id);
  if (!target) throw new HttpError(404, routineNotFound);
  // After the existence check, so a 404 does not store the first-use date (#153).
  const anchorDate = await routineAnchorDate(client, current);
  const period = periodFor(target.cadence, date, anchorDate);
  // An N-per-week routine checks single days of its week; the skip still covers the whole week (#245).
  return {
    period,
    checkStart: target.timesPerWeek ? date : period.start,
    hasUnit: target.hasUnit,
  };
}

export function checkRoutes(pool: Pool, today: () => string) {
  const router = Router();

  router.get('/checklist', async (req, res) => {
    const { cadence, date } = checklistQuery.parse(req.query);
    const current = today();
    const target = date ?? current;
    const rangeError = dateRangeError(target, current);
    if (rangeError) throw new HttpError(400, rangeError);
    const anchorDate = await routineAnchorDate(pool, current);
    const period = periodFor(cadence, target, anchorDate);
    const rows = await listChecklist(pool, {
      cadence,
      periodStart: period.start,
      target,
      periodEnd: period.end,
    });
    // From today, not from the requested date; a period already over has none left.
    const daysLeft = daysBetween(current, period.end);
    const neighbour = (days: number) => {
      const other = addDays(target, days);
      return dateRangeError(other, current) ? null : other;
    };
    res.json({
      date: target,
      today: current,
      previousDate: neighbour(-1),
      nextDate: neighbour(1),
      period,
      remainingDays: Math.max(daysLeft, 0),
      endsSoon: daysLeft >= 0 && daysLeft < endingDays,
      items: rows,
    });
  });

  // PUT and DELETE both answer with the final state, so repeating either changes nothing.
  const changeCheck = async (req: Request, res: Response, checked: boolean) => {
    const { id, date } = checkParams.parse(req.params);
    // Only PUT carries a body; DELETE removes the check with its amount.
    const { amount } = checked ? checkInput.parse(requestBody(req.body)) : { amount: undefined };
    const current = today();
    const rangeError = dateRangeError(date, current);
    if (rangeError) throw new HttpError(400, rangeError);
    const reply = await inTransaction(pool, async (client) => {
      const { period, checkStart, hasUnit } = await lockRoutinePeriod(client, id, date, current);
      if (checked && amount != null && !hasUnit) throw new HttpError(400, noUnit);
      if (checked) {
        if (await isSkipped(client, id, period.start)) throw new HttpError(409, skippedAlready);
      }
      if (checked) await saveCheck(client, id, checkStart, amount);
      else await removeCheck(client, id, checkStart);
      return {
        status: 200,
        body: {
          routineId: id,
          date,
          period,
          checked,
          ...(checked && amount !== undefined ? { amount } : {}),
        },
      };
    });
    res.status(reply.status).json(reply.body);
  };

  router.put('/routines/:id/checks/:date', (req, res) => changeCheck(req, res, true));
  router.delete('/routines/:id/checks/:date', (req, res) => changeCheck(req, res, false));

  // Skips follow the same rules as checks: the editable days, one row per period, repeats change nothing.
  // PUT again with another reason replaces the reason. A checked period cannot be skipped (409).
  router.put('/routines/:id/skips/:date', async (req, res) => {
    const { id, date } = checkParams.parse(req.params);
    const { reason } = skipInput.parse(requestBody(req.body));
    const current = today();
    const rangeError = dateRangeError(date, current);
    if (rangeError) throw new HttpError(400, rangeError);
    const reply = await inTransaction(pool, async (client) => {
      const { period } = await lockRoutinePeriod(client, id, date, current);
      if (await hasCheckInPeriod(client, id, period.start, period.end))
        throw new HttpError(409, checkedAlready);
      await saveSkip(client, id, period.start, reason);
      return { status: 200, body: { routineId: id, date, period, skipped: true, reason } };
    });
    res.status(reply.status).json(reply.body);
  });

  router.delete('/routines/:id/skips/:date', async (req, res) => {
    const { id, date } = checkParams.parse(req.params);
    const current = today();
    const rangeError = dateRangeError(date, current);
    if (rangeError) throw new HttpError(400, rangeError);
    const reply = await inTransaction(pool, async (client) => {
      const { period } = await lockRoutinePeriod(client, id, date, current);
      await removeSkip(client, id, period.start);
      return { status: 200, body: { routineId: id, date, period, skipped: false, reason: null } };
    });
    res.status(reply.status).json(reply.body);
  });

  return router;
}
