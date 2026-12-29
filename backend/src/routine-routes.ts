import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import {
  archiveRoutine,
  insertRoutine,
  listArchivedRoutines,
  listRoutines,
  lockRoutine,
  lockRoutineSchedule,
  mergeWeeklyChecks,
  moveRoutine,
  renameInCategory,
  renameRoutine,
  restoreRoutine,
  routineColumns,
  routineNotFound,
  setRoutineProjectLink,
  updateRoutineAmount,
  updateRoutineSchedule,
} from './data/routines.js';
import { bodyId, pathId } from './ids.js';
import { badRequest, badRequestMessage, requestBody } from './request-input.js';
import {
  anchorSettingKey,
  normalizeWeekdays,
  routineCadence,
  routineCategory,
  routineInput,
  routineName,
  routineTarget,
  routineTimesPerWeek,
  routineUnit,
  routineWeekdays,
} from './routines.js';
import { auditContext, writeAudit } from './standard/audit.js';
import { HttpError } from './standard/http.js';
import { inTransaction } from './transaction.js';

// Other modules still import these from here.
export { listRoutines, routineColumns, routineNotFound };
export type { Db } from './data/routines.js';

export const listQuery = z.object({
  cadence: routineCadence.optional(),
  archived: z.enum(['true', 'false'], { error: 'archived must be true or false' }).optional(),
});
export const routineId = pathId('Invalid routine ID');

const idParam = z.object({ id: routineId });
// `category` moves a daily routine to another category; left out, the routine stays where it is (#546).
export const renameInput = z.object(
  { name: routineName, category: routineCategory.optional() },
  badRequest,
);
// One step up or down, or straight to a place in the group (`position`, counted from 0: the last place is the
// number of routines minus one). Dragging a routine five places is one request with `position` (#413).
export const moveInput = z.union(
  [
    z.object(
      { direction: z.enum(['up', 'down'], { error: 'Direction must be up or down' }) },
      badRequest,
    ),
    z.object(
      {
        position: z
          .number({ error: 'Position must be a whole number from 0' })
          .int({ error: 'Position must be a whole number from 0' })
          .min(0, { error: 'Position must be a whole number from 0' })
          .max(999, { error: 'Position must be a whole number from 0' }),
      },
      badRequest,
    ),
  ],
  {
    // An array or a bare value is the same refusal as on every other route; an object with neither field says what to send.
    error: (issue) =>
      typeof issue.input === 'object' && issue.input !== null && !Array.isArray(issue.input)
        ? 'Send a direction (up or down) or a position'
        : badRequestMessage,
  },
);

// The whole amount setting of a routine at once, so repeating a request changes nothing. The unit may change or go
// (decision on #276): amounts already recorded keep their numbers and show the new unit, and are hidden, not
// deleted, while there is no unit.
export const amountInput = z.object(
  { unit: routineUnit.nullish(), targetAmount: routineTarget.nullish() },
  badRequest,
);

// The whole schedule of a routine at once, so repeating a request changes nothing: weekdays for a daily routine,
// times per week for a weekly one (null or left out: every day, or once a week).
export const scheduleInput = z.object(
  { weekdays: routineWeekdays.nullish(), timesPerWeek: routineTimesPerWeek.nullish() },
  badRequest,
);

export const projectLinkInput = z.object(
  {
    projectLinkId: bodyId('Invalid project to link').nullable(),
  },
  badRequest,
);

export function routineRoutes(pool: Pool, today: () => string) {
  const router = Router();

  router.get('/', async (req, res) => {
    const { cadence, archived } = listQuery.parse(req.query);
    const list = archived === 'true' ? listArchivedRoutines : listRoutines;
    res.json({ routines: await list(pool, cadence) });
  });

  router.post('/', async (req, res) => {
    const input = routineInput.parse(requestBody(req.body));
    const routine = await insertRoutine(pool, {
      name: input.name,
      cadence: input.cadence,
      category: input.category ?? null,
      anchorKey: anchorSettingKey,
      anchorDate: today(),
      weekdays: normalizeWeekdays(input.weekdays),
      timesPerWeek: input.timesPerWeek ?? null,
      unit: input.unit ?? null,
      targetAmount: input.targetAmount ?? null,
    });
    res.status(201).json({ routine });
  });

  router.patch('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { name, category } = renameInput.parse(requestBody(req.body));
    if (category === undefined) {
      res.json({ routine: await renameRoutine(pool, id, name) });
      return;
    }
    const reply = await inTransaction(pool, async (client) => {
      const current = await lockRoutineSchedule(client, id);
      if (!current) throw new HttpError(404, routineNotFound);
      if (current.cadence !== 'daily')
        throw new HttpError(400, 'Only daily routines can have a category');
      return {
        status: 200,
        body: { routine: await renameInCategory(client, id, name, category) },
      };
    });
    res.status(reply.status).json(reply.body);
  });

  // Swaps the routine with its neighbour, or puts it at a position, and renumbers the group 0..n in one transaction.
  router.post('/:id/move', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const move = moveInput.parse(requestBody(req.body));
    const reply = await inTransaction(pool, async (client) => ({
      status: 200,
      body: { routines: await moveRoutine(client, id, move) },
    }));
    res.status(reply.status).json(reply.body);
  });

  // A schedule change applies to the whole history (decision on #276): past periods are read with the new
  // schedule. Switching a weekly routine between once a week and N times a week also converts its checks, in
  // the same transaction, and writes an audit entry.
  router.put('/:id/schedule', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const input = scheduleInput.parse(requestBody(req.body));
    const reply = await inTransaction(pool, async (client) => {
      const before = await lockRoutineSchedule(client, id);
      if (!before) throw new HttpError(404, routineNotFound);
      if (input.weekdays && before.cadence !== 'daily')
        throw new HttpError(400, 'Only daily routines can have weekdays');
      if (input.weekdays?.length === 0) throw new HttpError(400, 'Choose at least one weekday');
      if (input.timesPerWeek && before.cadence !== 'weekly')
        throw new HttpError(400, 'Only weekly routines can have times per week');
      const weekdays = normalizeWeekdays(input.weekdays);
      const timesPerWeek = input.timesPerWeek ?? null;
      let converted = null as null | { from: string; to: string };
      if (
        before.cadence === 'weekly' &&
        (before.timesPerWeek === null) !== (timesPerWeek === null)
      ) {
        if (timesPerWeek !== null) {
          // Once a week -> N times: a check sits on the week's first day, so it stays there as a check on that
          // day only. Nothing moves; skips (one per week, at the week start) stay as they are.
          converted = { from: 'once a week', to: 'times per week' };
        } else {
          await mergeWeeklyChecks(client, id);
          converted = { from: 'times per week', to: 'once a week' };
        }
      }
      const routine = await updateRoutineSchedule(client, id, weekdays, timesPerWeek);
      await writeAudit(client, {
        ...auditContext(req, res),
        action: 'update',
        entity: 'routine_schedule',
        entityId: id,
        before: { weekdays: before.weekdays, timesPerWeek: before.timesPerWeek },
        after: { weekdays, timesPerWeek, ...(converted ? { checksConverted: converted } : {}) },
      });
      return { status: 200, body: { routine } };
    });
    res.status(reply.status).json(reply.body);
  });

  router.put('/:id/amount', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { unit = null, targetAmount = null } = amountInput.parse(requestBody(req.body));
    const reply = await inTransaction(pool, async (client) => {
      if (!(await lockRoutine(client, id))) throw new HttpError(404, routineNotFound);
      if (targetAmount !== null && unit === null)
        throw new HttpError(400, 'Enter a unit for the target');
      return {
        status: 200,
        body: { routine: await updateRoutineAmount(client, id, unit, targetAmount) },
      };
    });
    res.status(reply.status).json(reply.body);
  });

  router.put('/:id/project-link', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { projectLinkId } = projectLinkInput.parse(requestBody(req.body));
    res.json({ routine: await setRoutineProjectLink(pool, id, projectLinkId) });
  });

  router.post('/:id/archive', async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json({ routine: await archiveRoutine(pool, id) });
  });

  // Undo of the archive: the routine comes back at the end of its group.
  router.post('/:id/restore', async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json({ routine: await restoreRoutine(pool, id) });
  });

  return router;
}
