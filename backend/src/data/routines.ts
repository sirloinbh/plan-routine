import type { Pool, PoolClient } from 'pg';

import { hasPgCode } from '../request-input.js';
import { HttpError } from '../standard/http.js';
import { onlyRow } from './rows.js';

// Queries for routines. Routes validate input and call these; the SQL, the row locks and their order live here.

export type Db = Pick<Pool, 'query'>;

export const routineColumns =
  'id, name, cadence, category, sort_order AS "sortOrder", project_link_id AS "projectLinkId", weekdays, times_per_week AS "timesPerWeek", unit, target_amount AS "targetAmount"';
export const routineNotFound = 'Routine not found';
const projectOrRoutineNotFound = 'Routine or project not found';

// Active routines only; archived ones keep their checks but leave the list. `limit` is for callers that must bound the
// result (the AI tool); the route lists them all.
export async function listRoutines(db: Db, cadence?: string, limit?: number) {
  const params: unknown[] = [cadence ?? null];
  if (limit !== undefined) params.push(limit);
  const { rows } = await db.query(
    `SELECT ${routineColumns} FROM routines
     WHERE archived_at IS NULL AND ($1::text IS NULL OR cadence = $1)
     ORDER BY cadence, category, sort_order, routines.id${limit === undefined ? '' : ' LIMIT $2'}`,
    params,
  );
  return rows;
}

// Archived routines of one cadence or of all, the last archived first (#543).
export async function listArchivedRoutines(db: Db, cadence?: string) {
  const { rows } = await db.query(
    `SELECT ${routineColumns} FROM routines
     WHERE archived_at IS NOT NULL AND ($1::text IS NULL OR cadence = $1)
     ORDER BY archived_at DESC, routines.id DESC`,
    [cadence ?? null],
  );
  return rows;
}

export type NewRoutine = {
  name: string;
  cadence: string;
  category: string | null;
  anchorKey: string;
  anchorDate: string;
  weekdays: number[] | null;
  timesPerWeek: number | null;
  unit: string | null;
  targetAmount: number | null;
};

// Creating the first routine counts as first use for four/twelve-week periods. One statement
// keeps both writes atomic. Concurrent adds may share a sort_order; id breaks the tie and the
// next move renumbers the group.
export async function insertRoutine(db: Db, input: NewRoutine) {
  const { rows } = await db.query(
    `WITH first_use AS (
       INSERT INTO app_settings (key, value) VALUES ($4, $5) ON CONFLICT (user_id, key) DO NOTHING
     )
     INSERT INTO routines (name, cadence, category, weekdays, times_per_week, unit, target_amount, sort_order)
     SELECT $1, $2::text, $3::text, $6::smallint[], $7::smallint, $8::text, $9::double precision, COALESCE(MAX(sort_order) + 1, 0) FROM routines
     WHERE cadence = $2::text AND category IS NOT DISTINCT FROM $3::text AND archived_at IS NULL
     RETURNING ${routineColumns}`,
    [
      input.name,
      input.cadence,
      input.category,
      input.anchorKey,
      input.anchorDate,
      input.weekdays,
      input.timesPerWeek,
      input.unit,
      input.targetAmount,
    ],
  );
  return rows[0];
}

export async function renameRoutine(db: Db, id: number, name: string) {
  const { rows } = await db.query(
    `UPDATE routines SET name = $1, updated_at = now()
     WHERE id = $2 AND archived_at IS NULL RETURNING ${routineColumns}`,
    [name, id],
  );
  if (!rows[0]) throw new HttpError(404, routineNotFound);
  return rows[0];
}

// Renames a daily routine and puts it in `category`. In another category it goes to the end of that group; in its own it
// keeps its place, so repeating a request changes nothing. Its checks belong to the routine and come with it (#546).
export async function renameInCategory(
  client: PoolClient,
  id: number,
  name: string,
  category: string,
) {
  const { rows } = await client.query(
    `UPDATE routines SET name = $1, category = $3::text, updated_at = now(),
       sort_order = CASE WHEN category = $3::text THEN sort_order ELSE (
         SELECT COALESCE(MAX(o.sort_order) + 1, 0) FROM routines o
         WHERE o.cadence = 'daily' AND o.category = $3::text AND o.archived_at IS NULL) END
     WHERE id = $2 AND cadence = 'daily' AND archived_at IS NULL RETURNING ${routineColumns}`,
    [name, id, category],
  );
  return rows[0];
}

export type RoutineMove = { direction: 'up' | 'down' } | { position: number };

// Swaps the routine with its neighbour, or puts it at `position` (past the end means the last place), and renumbers
// the group 0..n. Run it in a transaction (it locks the group).
export async function moveRoutine(client: PoolClient, id: number, move: RoutineMove) {
  const target = await client.query<{ cadence: string; category: string | null }>(
    'SELECT cadence, category FROM routines WHERE id = $1 AND archived_at IS NULL',
    [id],
  );
  if (!target.rows[0]) throw new HttpError(404, routineNotFound);
  // Lock the whole group in id order so concurrent moves queue instead of deadlocking.
  await client.query(
    `SELECT id FROM routines
     WHERE cadence = $1 AND category IS NOT DISTINCT FROM $2 AND archived_at IS NULL
     ORDER BY id FOR UPDATE`,
    [target.rows[0].cadence, target.rows[0].category],
  );
  const group = await client.query<{ id: number }>(
    `SELECT id FROM routines
     WHERE cadence = $1 AND category IS NOT DISTINCT FROM $2 AND archived_at IS NULL
     ORDER BY sort_order, routines.id`,
    [target.rows[0].cadence, target.rows[0].category],
  );
  const ids = group.rows.map((row) => row.id);
  const index = ids.indexOf(id);
  if (index < 0) {
    // Archived by another request between the two reads.
    throw new HttpError(404, routineNotFound);
  }
  if ('position' in move) {
    const [moving] = ids.splice(index, 1);
    if (moving !== undefined) ids.splice(Math.min(move.position, ids.length), 0, moving);
  } else {
    const swapWith = move.direction === 'up' ? index - 1 : index + 1;
    const moving = ids[index];
    const other = ids[swapWith];
    if (moving !== undefined && other !== undefined) {
      ids[index] = other;
      ids[swapWith] = moving;
    }
  }
  await client.query(
    `UPDATE routines SET sort_order = ordered.position - 1, updated_at = now()
     FROM unnest($1::bigint[]) WITH ORDINALITY AS ordered(id, position)
     WHERE routines.id = ordered.id AND routines.sort_order <> ordered.position - 1`,
    [ids],
  );
  const { rows } = await client.query(
    `SELECT ${routineColumns} FROM routines WHERE id = ANY($1::bigint[]) ORDER BY sort_order, routines.id`,
    [ids],
  );
  return rows;
}

export type RoutineSchedule = {
  cadence: string;
  weekdays: number[] | null;
  timesPerWeek: number | null;
  hasUnit: boolean;
};

// The routine's current schedule, locked for the rest of the transaction; undefined when missing or archived.
export async function lockRoutineSchedule(client: PoolClient, id: number) {
  const current = await client.query<RoutineSchedule>(
    `SELECT cadence, weekdays, times_per_week AS "timesPerWeek", unit IS NOT NULL AS "hasUnit"
     FROM routines WHERE id = $1 AND archived_at IS NULL FOR UPDATE`,
    [id],
  );
  return current.rows[0];
}

// N times a week -> once a week: each week's checks collapse into one check on the week's first day (Sunday),
// keeping the earliest check time and the sum of the week's amounts. Skips stay (a skipped week has no
// checks, so there is nothing to merge into it).
export async function mergeWeeklyChecks(client: PoolClient, id: number) {
  await client.query(
    `WITH weeks AS (
       DELETE FROM routine_checks WHERE routine_id = $1
       RETURNING period_start, checked_at, amount
     ), merged AS (
       SELECT (period_start - EXTRACT(DOW FROM period_start)::int) AS week_start,
              min(checked_at) AS checked_at, sum(amount) AS amount
       FROM weeks GROUP BY 1
     )
     INSERT INTO routine_checks (routine_id, period_start, checked_at, amount)
     SELECT $1, week_start, checked_at, amount FROM merged`,
    [id],
  );
}

export async function updateRoutineSchedule(
  client: PoolClient,
  id: number,
  weekdays: number[] | null,
  timesPerWeek: number | null,
) {
  const { rows } = await client.query(
    `UPDATE routines SET weekdays = $1::smallint[], times_per_week = $2::smallint, updated_at = now()
     WHERE id = $3 RETURNING ${routineColumns}`,
    [weekdays, timesPerWeek, id],
  );
  return rows[0];
}

// Locks the routine; false when it is missing or archived.
export async function lockRoutine(client: PoolClient, id: number) {
  const current = await client.query(
    'SELECT 1 FROM routines WHERE id = $1 AND archived_at IS NULL FOR UPDATE',
    [id],
  );
  return current.rows[0] !== undefined;
}

export async function updateRoutineAmount(
  client: PoolClient,
  id: number,
  unit: string | null,
  targetAmount: number | null,
) {
  const { rows } = await client.query(
    `UPDATE routines SET unit = $1, target_amount = $2, updated_at = now()
     WHERE id = $3 RETURNING ${routineColumns}`,
    [unit, targetAmount, id],
  );
  return rows[0];
}

// Null clears the link. A project removed meanwhile answers 404, not a database error.
export async function setRoutineProjectLink(db: Db, id: number, projectLinkId: number | null) {
  const { rows } = await db
    .query(
      `UPDATE routines SET project_link_id = $1::bigint, updated_at = now()
       WHERE id = $2 AND archived_at IS NULL
         AND ($1::bigint IS NULL OR EXISTS (SELECT 1 FROM project_links WHERE id = $1::bigint))
       RETURNING ${routineColumns}`,
      [projectLinkId, id],
    )
    .catch((error: unknown) => {
      // The project was deleted after the EXISTS check: the foreign key refuses the link (#152).
      if (hasPgCode(error, '23503')) throw new HttpError(404, projectOrRoutineNotFound);
      throw error;
    });
  if (!rows[0]) throw new HttpError(404, projectOrRoutineNotFound);
  return rows[0];
}

// "Delete" archives: the routine leaves the list but its past checks stay.
export async function archiveRoutine(db: Db, id: number) {
  const { rows } = await db.query(
    `UPDATE routines SET archived_at = now(), updated_at = now()
     WHERE id = $1 AND archived_at IS NULL RETURNING ${routineColumns}`,
    [id],
  );
  if (!rows[0]) throw new HttpError(404, routineNotFound);
  return rows[0];
}

// Brings an archived routine back (#413 undo of the archive). It goes to the end of its group, so the order of the
// routines that stayed is not touched; its past checks were kept, so they count again. 404 when it is missing or not
// archived, so a second restore changes nothing.
export async function restoreRoutine(db: Db, id: number) {
  const { rows } = await db.query(
    `UPDATE routines SET archived_at = NULL, updated_at = now(),
       sort_order = (SELECT COALESCE(MAX(o.sort_order) + 1, 0) FROM routines o
                     WHERE o.cadence = routines.cadence AND o.category IS NOT DISTINCT FROM routines.category
                       AND o.archived_at IS NULL)
     WHERE id = $1 AND archived_at IS NOT NULL RETURNING ${routineColumns}`,
    [id],
  );
  if (!rows[0]) throw new HttpError(404, routineNotFound);
  return rows[0];
}

export const anchorSettingKey = 'routine_anchor_date';

const dateValue = /^\d{4}-\d{2}-\d{2}$/;

function storedDate(value: string) {
  if (!dateValue.test(value))
    throw new Error(`The stored ${anchorSettingKey} is not a YYYY-MM-DD date: ${value}`);
  return value;
}

// Reads the stored first-use date with a plain SELECT, so a GET takes no write lock (#153). Only when no row exists
// does the first call store today. The no-op DO UPDATE always returns the row, even when a concurrent first call wins
// the insert (DO NOTHING plus a SELECT would miss that row under READ COMMITTED).
export async function routineAnchorDate(db: Db, today: string) {
  const existing = await db.query<{ value: string }>(
    'SELECT value FROM app_settings WHERE key = $1',
    [anchorSettingKey],
  );
  if (existing.rows[0]) return storedDate(existing.rows[0].value);
  const { rows } = await db.query<{ value: string }>(
    `INSERT INTO app_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (user_id, key) DO UPDATE SET value = app_settings.value
     RETURNING value`,
    [anchorSettingKey, today],
  );
  return storedDate(onlyRow(rows).value);
}
