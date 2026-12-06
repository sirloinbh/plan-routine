import type { PoolClient } from 'pg';

import type { Db } from './routines.js';
import { onlyRow } from './rows.js';

// Queries for Mandalarts and their 81 cells. Routes validate input, mirror the grid and call these.

export type MandalartRow = { id: number; title: string; createdAt: string; updatedAt: string };
export type CellRow = { block: number; position: number; text: string };

const columns = `id, title, created_at AS "createdAt", updated_at AS "updatedAt"`;

// Counts the filled cells the grid shows: stored outer centres are ignored and mirrored from block 4 instead.
export async function listMandalarts(db: Db) {
  const { rows } = await db.query<MandalartRow & { filledCount: number }>(
    `SELECT m.id, m.title, m.created_at AS "createdAt", m.updated_at AS "updatedAt",
       (SELECT count(*)::int FROM mandalart_cells c WHERE c.mandalart_id = m.id
          AND c.text <> '' AND (c.position <> 4 OR c.block = 4)) +
       (SELECT count(*)::int FROM mandalart_cells c WHERE c.mandalart_id = m.id
          AND c.text <> '' AND c.block = 4 AND c.position <> 4) AS "filledCount"
     FROM mandalarts m ORDER BY m.updated_at DESC, m.id DESC`,
  );
  return rows;
}

export async function findMandalart(db: Db, id: number) {
  const { rows } = await db.query<MandalartRow>(`SELECT ${columns} FROM mandalarts WHERE id = $1`, [
    id,
  ]);
  return rows[0];
}

export async function listCells(db: Db, id: number) {
  const { rows } = await db.query<CellRow>(
    'SELECT block, position, text FROM mandalart_cells WHERE mandalart_id = $1',
    [id],
  );
  return rows;
}

// All 81 cells are created with the Mandalart (decision on #345), so later writes only change their text.
export async function insertMandalart(client: PoolClient, title: string) {
  const { rows } = await client.query<MandalartRow>(
    `INSERT INTO mandalarts (title) VALUES ($1) RETURNING ${columns}`,
    [title],
  );
  const inserted = onlyRow(rows);
  await client.query(
    `INSERT INTO mandalart_cells (mandalart_id, block, position)
     SELECT $1, b, p FROM generate_series(0, 8) AS b, generate_series(0, 8) AS p`,
    [inserted.id],
  );
  return inserted;
}

/** True when the Mandalart exists. */
export async function renameMandalart(db: Db, id: number, title: string) {
  const { rows } = await db.query(
    'UPDATE mandalarts SET title = $1, updated_at = now() WHERE id = $2 RETURNING id',
    [title, id],
  );
  return rows.length > 0;
}

/** Locks the row for the cell write that follows; true when the Mandalart exists. Run it in a transaction. */
export async function lockMandalart(client: PoolClient, id: number) {
  const { rows } = await client.query('SELECT id FROM mandalarts WHERE id = $1 FOR UPDATE', [id]);
  return rows.length > 0;
}

// Upsert, so a Mandalart whose rows are missing is repaired too. Run it in a transaction.
export async function replaceCells(
  client: PoolClient,
  id: number,
  cells: { blocks: number[]; positions: number[]; texts: string[] },
) {
  await client.query(
    `INSERT INTO mandalart_cells (mandalart_id, block, position, text)
     SELECT $1, b, p, t FROM unnest($2::smallint[], $3::smallint[], $4::text[]) AS cell(b, p, t)
     ON CONFLICT (mandalart_id, block, position) DO UPDATE SET text = EXCLUDED.text`,
    [id, cells.blocks, cells.positions, cells.texts],
  );
  await client.query('UPDATE mandalarts SET updated_at = now() WHERE id = $1', [id]);
}

/** True when a Mandalart was deleted. */
export async function deleteMandalart(db: Db, id: number) {
  const { rows } = await db.query('DELETE FROM mandalarts WHERE id = $1 RETURNING id', [id]);
  return rows.length > 0;
}
