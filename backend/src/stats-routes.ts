import { Router } from 'express';
import type { Pool } from 'pg';

import {
  buildStats,
  type StatsCheck,
  type StatsRoutine,
  type StatsSkip,
  statsWindowStart,
} from './routine-stats.js';
import { routineAnchorDate } from './routines.js';

export function statsRoutes(pool: Pool, today: () => string) {
  const router = Router();

  // Archived routines are included: their past periods still count (issue #11). All checks and skips are
  // read in full only from the stats window on; older rows come back compact, because a best streak can
  // reach back to a routine's first record (#244, #403).
  router.get('/', async (_req, res) => {
    const current = today();
    const anchorDate = await routineAnchorDate(pool, current);
    const routines = await pool.query<StatsRoutine>(
      `SELECT id, name, cadence, category, sort_order AS "sortOrder",
         (created_at AT TIME ZONE 'Asia/Seoul')::date AS "createdOn",
         (archived_at AT TIME ZONE 'Asia/Seoul')::date AS "archivedOn",
         weekdays, times_per_week AS "timesPerWeek", unit, target_amount AS "targetAmount"
       FROM routines
       ORDER BY cadence, category, sort_order, routines.id`,
    );
    const windowStart = statsWindowStart(current, anchorDate);
    const checks = await pool.query<StatsCheck>(
      `SELECT routine_id AS "routineId", period_start AS "periodStart", amount
       FROM routine_checks
       WHERE period_start >= $1`,
      [windowStart],
    );
    const skips = await pool.query<StatsSkip>(
      `SELECT routine_id AS "routineId", period_start AS "periodStart"
       FROM routine_skips
       WHERE period_start >= $1`,
      [windowStart],
    );
    // Older rows only feed the streaks: one row per period, and N-per-week checks grouped per week.
    const olderChecks = await pool.query<StatsCheck>(
      `SELECT c.routine_id AS "routineId", count(*)::int AS count,
         CASE WHEN r.times_per_week IS NULL THEN c.period_start
              ELSE c.period_start - EXTRACT(DOW FROM c.period_start)::int END AS "periodStart"
       FROM routine_checks c
       JOIN routines r ON r.id = c.routine_id
       WHERE c.period_start < $1
       GROUP BY 1, 3`,
      [windowStart],
    );
    const olderSkips = await pool.query<StatsSkip>(
      `SELECT routine_id AS "routineId", period_start AS "periodStart"
       FROM routine_skips
       WHERE period_start < $1`,
      [windowStart],
    );
    res.json(
      buildStats({
        today: current,
        anchorDate,
        routines: routines.rows,
        checks: checks.rows,
        skips: skips.rows,
        olderChecks: olderChecks.rows,
        olderSkips: olderSkips.rows,
      }),
    );
  });

  return router;
}
