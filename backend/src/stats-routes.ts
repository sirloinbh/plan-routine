import { Router } from 'express';
import type { Pool } from 'pg';

import { loadDayStreakRows, loadStatsRows } from './data/stats.js';
import { buildDayStreak, buildStats } from './routine-stats.js';
import { routineAnchorDate } from './routines.js';

export function statsRoutes(pool: Pool, today: () => string) {
  const router = Router();

  router.get('/', async (_req, res) => {
    const current = today();
    const anchorDate = await routineAnchorDate(pool, current);
    const rows = await loadStatsRows(pool, current, anchorDate);
    res.json(buildStats({ today: current, anchorDate, ...rows }));
  });

  // The Today page asks for this after every check, so it does not build the whole stats answer (#403).
  router.get('/day-streak', async (_req, res) => {
    const rows = await loadDayStreakRows(pool);
    res.json({ dayStreak: buildDayStreak({ today: today(), ...rows }) });
  });

  return router;
}
