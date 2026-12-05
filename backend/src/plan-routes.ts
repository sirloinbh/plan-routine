import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import {
  deletePlan,
  insertPlan,
  listPlans,
  lockPlan,
  type PlanRow,
  updatePlan,
} from './data/plans.js';
import { pathId } from './ids.js';
import {
  calendarDate,
  lastPlanDate,
  type PlanHorizon,
  planHorizons,
  planPeriodFor,
} from './periods.js';
import { badRequest, noNul, nulMessage, requestBody } from './request-input.js';
import { routineAnchorDate } from './routines.js';
import { auditContext, writeAudit } from './standard/audit.js';
import { HttpError } from './standard/http.js';
import { inTransaction } from './transaction.js';

export const planStatuses = ['planned', 'in_progress', 'done', 'dropped'] as const;

const planNotFound = 'Plan not found';

const idParam = z.object({ id: pathId('Invalid plan ID') });

const horizon = z.enum(planHorizons, {
  error: (issue) =>
    issue.input === undefined
      ? 'Choose a horizon'
      : `Horizon must be one of ${planHorizons.join(', ')}`,
});
const periodStart = calendarDate.refine(
  (value) => value >= '2000-01-01' && value <= lastPlanDate,
  `Period start must be from 2000-01-01 to ${lastPlanDate}`,
);
const title = z
  .string({
    error: (issue) => (issue.input === undefined ? 'Enter a title' : 'The title must be text'),
  })
  .trim()
  .refine((value) => value.length >= 1, 'Enter a title')
  .refine((value) => value.length <= 200, 'The title must be 200 characters or fewer')
  .refine(noNul, nulMessage);
// A blank description is the same as none.
const description = z
  .string({ error: 'The description must be text' })
  .trim()
  .refine((value) => value.length <= 2000, 'The description must be 2000 characters or fewer')
  .refine(noNul, nulMessage)
  .nullish()
  .transform((value) => value || null);
const status = z.enum(planStatuses, {
  error: `Status must be one of ${planStatuses.join(', ')}`,
});

export const planQuery = z.object({ horizon, periodStart: periodStart.optional() }, badRequest);

export const planInput = z.object(
  { horizon, periodStart: periodStart.optional(), title, description, status: status.optional() },
  badRequest,
);

// The horizon of a plan never changes; a plan on another horizon is a new plan.
export const planPatchInput = z
  .object(
    {
      periodStart: periodStart.optional(),
      title: title.optional(),
      description: description.optional(),
      status: status.optional(),
    },
    badRequest,
  )
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    error: 'Send at least one field to change',
  });

const withEnd = (row: PlanRow, anchorDate: string) => ({
  ...row,
  periodEnd: planPeriodFor(row.horizon, row.periodStart, anchorDate).end,
});

export function planRoutes(pool: Pool, today: () => string) {
  const router = Router();

  // A date picks its period: any day of it names it. Without a date, the period holding today.
  const periodOf = async (db: Pool, which: PlanHorizon, date: string | undefined) => {
    const anchorDate = await routineAnchorDate(db, today());
    return { anchorDate, period: planPeriodFor(which, date ?? today(), anchorDate) };
  };

  router.get('/', async (req, res) => {
    const query = planQuery.parse(req.query);
    const { anchorDate, period } = await periodOf(pool, query.horizon, query.periodStart);
    const rows = await listPlans(pool, query.horizon, period.start);
    res.json({
      horizon: query.horizon,
      period,
      plans: rows.map((row) => withEnd(row, anchorDate)),
    });
  });

  router.post('/', async (req, res) => {
    const input = planInput.parse(requestBody(req.body));
    const reply = await inTransaction(pool, async (client) => {
      const anchorDate = await routineAnchorDate(client, today());
      const period = planPeriodFor(input.horizon, input.periodStart ?? today(), anchorDate);
      const plan = await insertPlan(client, {
        horizon: input.horizon,
        periodStart: period.start,
        title: input.title,
        description: input.description,
        status: input.status ?? 'planned',
      });
      await writeAudit(client, {
        ...auditContext(req, res),
        action: 'create',
        entity: 'plan',
        entityId: plan.id,
        after: plan,
      });
      return { status: 201, body: { plan: withEnd(plan, anchorDate) } };
    });
    res.status(reply.status).json(reply.body);
  });

  router.patch('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const input = planPatchInput.parse(requestBody(req.body));
    const reply = await inTransaction(pool, async (client) => {
      const before = await lockPlan(client, id);
      if (!before) throw new HttpError(404, planNotFound);
      const anchorDate = await routineAnchorDate(client, today());
      const start = input.periodStart
        ? planPeriodFor(before.horizon, input.periodStart, anchorDate).start
        : before.periodStart;
      const after = await updatePlan(client, id, before.horizon, {
        title: input.title ?? before.title,
        description: input.description === undefined ? before.description : input.description,
        status: input.status ?? before.status,
        periodStart: start,
      });
      await writeAudit(client, {
        ...auditContext(req, res),
        action: 'update',
        entity: 'plan',
        entityId: id,
        before,
        after,
      });
      return { status: 200, body: { plan: withEnd(after, anchorDate) } };
    });
    res.status(reply.status).json(reply.body);
  });

  router.delete('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const reply = await inTransaction(pool, async (client) => {
      const removed = await deletePlan(client, id);
      if (!removed) throw new HttpError(404, planNotFound);
      await writeAudit(client, {
        ...auditContext(req, res),
        action: 'delete',
        entity: 'plan',
        entityId: id,
        before: removed,
      });
      return { status: 200, body: { id } };
    });
    res.status(reply.status).json(reply.body);
  });

  return router;
}
