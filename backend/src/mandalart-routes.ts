import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import {
  deleteMandalart,
  findMandalart,
  insertMandalart,
  listCells,
  listMandalarts,
  lockMandalart,
  renameMandalart,
  replaceCells,
} from './data/mandalarts.js';
import type { Db } from './data/routines.js';
import { pathId } from './ids.js';
import { badRequest, noNul, nulMessage, requestBody } from './request-input.js';
import { HttpError } from './standard/http.js';
import { inTransaction } from './transaction.js';

const notFoundMessage = 'Mandalart not found';
const idParam = z.object({ id: pathId('Invalid Mandalart ID') });

export const mandalartTitleInput = z.object(
  {
    title: z
      .string({
        error: (issue) => (issue.input === undefined ? 'Enter a title' : 'The title must be text'),
      })
      .trim()
      .refine((value) => value.length >= 1, 'Enter a title')
      .refine((value) => value.length <= 100, 'The title must be 100 characters or fewer')
      .refine(noNul, nulMessage),
  },
  badRequest,
);

const cellText = z
  .string({ error: 'A cell must be text' })
  .trim()
  .refine((value) => value.length <= 100, 'A cell must be 100 characters or fewer')
  .refine(noNul, nulMessage);
// 9 blocks of 9 cells: cells[block][position]. Keep .max() first (zod refuses an oversized array before reading it).
const block = z
  .array(cellText, { error: 'Each block must have 9 cells' })
  .max(9, 'Each block must have 9 cells')
  .refine((cells) => cells.length === 9, 'Each block must have 9 cells');
export const mandalartCellsInput = z.object(
  {
    cells: z
      .array(block, { error: 'The grid must have 9 blocks' })
      .max(9, 'The grid must have 9 blocks')
      .refine((blocks) => blocks.length === 9, 'The grid must have 9 blocks'),
  },
  badRequest,
);

const centre = 4;

/** The grid as 9 blocks of 9 cells, with the centre of each outer block equal to its sub-goal (block 4, same position). */
export function mirrorGrid(cells: string[][]): string[][] {
  return cells.map((cellsOfBlock, b) =>
    b === centre
      ? [...cellsOfBlock]
      : cellsOfBlock.map((text, p) => (p === centre ? (cells[centre]?.[b] ?? text) : text)),
  );
}

type Row = { block: number; position: number; text: string };
const emptyGrid = () => Array.from({ length: 9 }, () => Array.from({ length: 9 }, () => ''));
const gridOf = (rows: Row[]) => {
  const grid = emptyGrid();
  for (const row of rows) {
    const block = grid[row.block];
    if (block) block[row.position] = row.text;
  }
  return mirrorGrid(grid);
};

export function mandalartRoutes(pool: Pool) {
  const router = Router();

  const load = async (db: Db, id: number) => {
    const found = await findMandalart(db, id);
    if (!found) throw new HttpError(404, notFoundMessage);
    return { ...found, cells: gridOf(await listCells(db, id)) };
  };

  router.get('/', async (_req, res) => {
    res.json({ mandalarts: await listMandalarts(pool) });
  });

  router.get('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params);
    res.json({ mandalart: await load(pool, id) });
  });

  router.post('/', async (req, res) => {
    const { title } = mandalartTitleInput.parse(requestBody(req.body));
    const reply = await inTransaction(pool, async (client) => {
      const created = await insertMandalart(client, title);
      return { status: 201, body: { mandalart: { ...created, cells: emptyGrid() } } };
    });
    res.status(reply.status).json(reply.body);
  });

  router.patch('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { title } = mandalartTitleInput.parse(requestBody(req.body));
    if (!(await renameMandalart(pool, id, title))) throw new HttpError(404, notFoundMessage);
    res.json({ mandalart: await load(pool, id) });
  });

  // Replaces the text of all 81 cells in one transaction. The centres of the outer blocks are not read from the
  // request: the server copies them from the sub-goals, so the grid cannot drift.
  router.put('/:id/cells', async (req, res) => {
    const { id } = idParam.parse(req.params);
    const { cells } = mandalartCellsInput.parse(requestBody(req.body));
    const grid = mirrorGrid(cells);
    const reply = await inTransaction(pool, async (client) => {
      if (!(await lockMandalart(client, id))) throw new HttpError(404, notFoundMessage);
      const blocks: number[] = [];
      const positions: number[] = [];
      const texts: string[] = [];
      grid.forEach((cellsOfBlock, b) =>
        cellsOfBlock.forEach((text, p) => {
          blocks.push(b);
          positions.push(p);
          texts.push(text);
        }),
      );
      await replaceCells(client, id, { blocks, positions, texts });
      return { status: 200, body: { mandalart: await load(client, id) } };
    });
    res.status(reply.status).json(reply.body);
  });

  router.delete('/:id', async (req, res) => {
    const { id } = idParam.parse(req.params);
    if (!(await deleteMandalart(pool, id))) throw new HttpError(404, notFoundMessage);
    res.json({ id });
  });

  return router;
}
