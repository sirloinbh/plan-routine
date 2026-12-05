import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { findDayDiary, listDayRoutines, listMonthDays } from './data/records.js';
import { addDays, calendarDate, shiftMonth } from './periods.js';
import { fromEarliestDate } from './request-input.js';
import { HttpError } from './standard/http.js';

// Same floor as the diary: PostgreSQL has no year 0000.
const earliestDate = '2000-01-01';

export const monthQuery = z.object({
  month: z
    .string({ error: 'Month must be in YYYY-MM format' })
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format')
    .optional(),
});
const dateParam = z.object({ date: calendarDate });

const earlyRecords = `Records can only be viewed ${fromEarliestDate}`;

export function recordRoutes(pool: Pool, today: () => string) {
  const router = Router();

  // One month for the calendar. Future days are left out: they have no record yet.
  router.get('/', async (req, res) => {
    const { month: requested } = monthQuery.parse(req.query);
    const current = today();
    const thisMonth = current.slice(0, 7);
    const month = requested ?? thisMonth;
    if (month > thisMonth) throw new HttpError(400, 'Records for a future month cannot be viewed');
    const firstDay = `${month}-01`;
    if (firstDay < earliestDate) throw new HttpError(400, earlyRecords);
    const lastDay = addDays(`${shiftMonth(month, 1)}-01`, -1);
    const rows = await listMonthDays(pool, firstDay, lastDay < current ? lastDay : current);
    const previous = shiftMonth(month, -1);
    res.json({
      today: current,
      month,
      previousMonth: `${previous}-01` < earliestDate ? null : previous,
      nextMonth: month < thisMonth ? shiftMonth(month, 1) : null,
      days: rows,
    });
  });

  // One day's record. Read-only: changes happen on the checklist and diary pages under their rules.
  router.get('/:date', async (req, res) => {
    const { date } = dateParam.parse(req.params);
    const current = today();
    if (date > current) throw new HttpError(400, 'Records for a future date cannot be viewed');
    if (date < earliestDate) throw new HttpError(400, earlyRecords);
    const routines = await listDayRoutines(pool, date);
    const diary = await findDayDiary(pool, date);
    res.json({
      date,
      today: current,
      progress: {
        checked: routines.filter((routine) => routine.checked).length,
        total: routines.filter((routine) => !routine.skipped).length,
      },
      routines: routines,
      diary: diary ?? null,
    });
  });

  return router;
}
