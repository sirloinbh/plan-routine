import {
  type StatsCheck,
  type StatsRoutine,
  type StatsSkip,
  statsWindowStart,
} from '../routine-stats.js';
import type { Db } from './routines.js';

const statsColumns = `id, name, cadence, category, sort_order AS "sortOrder",
         (created_at AT TIME ZONE 'Asia/Seoul')::date AS "createdOn",
         (archived_at AT TIME ZONE 'Asia/Seoul')::date AS "archivedOn",
         weekdays, times_per_week AS "timesPerWeek", unit, target_amount AS "targetAmount"`;

/** What the day streak needs: the daily routines, archived ones included, with the dates of their checks and skips. */
export async function loadDayStreakRows(db: Db) {
  const routines = await db.query<StatsRoutine>(
    `SELECT ${statsColumns} FROM routines WHERE cadence = 'daily' ORDER BY id`,
  );
  const datesOf = async (table: 'routine_checks' | 'routine_skips') => {
    const { rows } = await db.query<StatsCheck>(
      `SELECT e.routine_id AS "routineId", e.period_start AS "periodStart"
         FROM ${table} e JOIN routines r ON r.id = e.routine_id
         WHERE r.cadence = 'daily'`,
    );
    return rows;
  };
  return {
    routines: routines.rows,
    checks: await datesOf('routine_checks'),
    skips: await datesOf('routine_skips'),
  };
}

// Reads for the stats page. Checks and skips are read in full only from the stats window on; older rows come
// back compact and only feed the streaks, because a best streak can reach back to a routine's first record
// (#244, #403).
// Archived routines are included: their past periods still count (issue #11).
export async function loadStatsRows(db: Db, today: string, anchorDate: string) {
  const routines = await db.query<StatsRoutine>(
    `SELECT ${statsColumns}
       FROM routines
       ORDER BY cadence, category, sort_order, routines.id`,
  );
  const windowStart = statsWindowStart(today, anchorDate);
  const checks = await db.query<StatsCheck>(
    `SELECT routine_id AS "routineId", period_start AS "periodStart", amount
       FROM routine_checks
       WHERE period_start >= $1`,
    [windowStart],
  );
  const skips = await db.query<StatsSkip>(
    `SELECT routine_id AS "routineId", period_start AS "periodStart"
       FROM routine_skips
       WHERE period_start >= $1`,
    [windowStart],
  );
  // Older rows only feed the streaks: one row per period, and N-per-week checks grouped per week.
  const olderChecks = await db.query<StatsCheck>(
    `SELECT c.routine_id AS "routineId", count(*)::int AS count,
         CASE WHEN r.times_per_week IS NULL THEN c.period_start
              ELSE c.period_start - EXTRACT(DOW FROM c.period_start)::int END AS "periodStart"
       FROM routine_checks c
       JOIN routines r ON r.id = c.routine_id
       WHERE c.period_start < $1
       GROUP BY 1, 3`,
    [windowStart],
  );
  const olderSkips = await db.query<StatsSkip>(
    `SELECT routine_id AS "routineId", period_start AS "periodStart"
       FROM routine_skips
       WHERE period_start < $1`,
    [windowStart],
  );
  return {
    routines: routines.rows,
    checks: checks.rows,
    skips: skips.rows,
    olderChecks: olderChecks.rows,
    olderSkips: olderSkips.rows,
  };
}
