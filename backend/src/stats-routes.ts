import { Router } from 'express';
import type { Pool } from 'pg';

import { loadStatsRows } from './data/stats.js';
import { buildStats } from './routine-stats.js';
import { routineAnchorDate } from './routines.js';

export function statsRoutes(pool: Pool, today: () => string) {
  const router = Router();

  router.get('/', async (_req, res) => {
    const current = today();
    const anchorDate = await routineAnchorDate(pool, current);
    const rows = await loadStatsRows(pool, current, anchorDate);
    res.json(buildStats({ today: current, anchorDate, ...rows }));
  });

  return router;
}
