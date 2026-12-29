import express, { type Request, type Response, Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { listCheckExportRows, listDiaryExportRows, readAllTables } from './data/export.js';
import { backupFile, restoreBackup } from './data/export-import.js';
import { toCsv } from './export-csv.js';
import { inTransaction } from './transaction.js';

export const exportVersion = 1;

// `keepMissing=true`: go on with an older export, and keep the current rows of the tables it lacks (#577).
export const importQuery = z.object({ keepMissing: z.enum(['true', 'false']).optional() });

// POST /api/export/import (#406): restores a file made by GET /api/export, replacing all data in one transaction.
export function exportImportRoute(pool: Pool) {
  const router = Router();
  router.post('/', express.json({ limit: '50mb' }), async (req: Request, res: Response) => {
    const parsed = backupFile.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({ error: 'The file is not an export of this app (expected version and tables)' });
      return;
    }
    const query = importQuery.safeParse(req.query);
    if (!query.success) {
      res.status(400).json({ error: 'keepMissing must be true or false' });
      return;
    }
    const keepMissing = query.data.keepMissing === 'true';
    const reply = await inTransaction(pool, (client) =>
      restoreBackup(client, parsed.data, { keepMissing }),
    );
    res.setHeader('Cache-Control', 'no-store');
    res.status(reply.status).json(reply.body);
  });
  return router;
}

export function exportRoutes(pool: Pool, today: () => string) {
  const router = Router();

  // Real data: never cached, and downloaded as a file rather than shown.
  const download = (res: Response, name: string, type: string, body: string) => {
    res.setHeader('Content-Type', `${type}; charset=utf-8`);
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(body);
  };

  router.get('/', async (_req, res) => {
    const current = today();
    const tables = await readAllTables(pool);
    download(
      res,
      `plan-routine-export-${current}.json`,
      'application/json',
      JSON.stringify({ version: exportVersion, exportedOn: current, tables }, null, 2),
    );
  });

  router.get('/checks.csv', async (_req, res) => {
    const rows = await listCheckExportRows(pool);
    download(
      res,
      `plan-routine-checks-${today()}.csv`,
      'text/csv',
      toCsv(
        [
          'date',
          'routine',
          'cadence',
          'category',
          'checked_at',
          'status',
          'amount',
          'unit',
          'skip_reason',
        ],
        rows.map((row) => [
          row.date,
          row.routine,
          row.cadence,
          row.category,
          row.checkedAt,
          row.status,
          row.amount,
          row.unit,
          row.reason,
        ]),
      ),
    );
  });

  router.get('/diary.csv', async (_req, res) => {
    const rows = await listDiaryExportRows(pool);
    download(
      res,
      `plan-routine-diary-${today()}.csv`,
      'text/csv',
      toCsv(
        [
          'date',
          'entry',
          'went_well',
          'could_be_better',
          'tomorrow',
          'mood',
          'energy',
          'updated_at',
        ],
        rows.map((row) => [
          row.date,
          row.body,
          row.goodNote,
          row.regretNote,
          row.tomorrowNote,
          row.mood,
          row.energy,
          row.updatedAt,
        ]),
      ),
    );
  });

  return router;
}
