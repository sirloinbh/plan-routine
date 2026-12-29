import type { Pool } from 'pg';

import { dbIsolated } from '../user-scope.js';
import { onlyMine, quote, skippedTables } from './export-import.js';

// Reads for the downloads. Routes name the files and shape the CSV text.

// Every table of the public schema, found at call time so a table added by a later migration is included without a
// change here. One read-only snapshot, so the tables agree with each other. On a role that obeys row-level security a
// table with a user_id gives the signed-in user's rows only (#525).
export async function readAllTables(pool: Pool) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const isolated = await dbIsolated(client);
    const names = await client.query<{ name: string; scoped: boolean }>(
      `SELECT table_name AS name, EXISTS (
         SELECT 1 FROM information_schema.columns c
         WHERE c.table_schema = t.table_schema AND c.table_name = t.table_name AND column_name = 'user_id'
       ) AS scoped
       FROM information_schema.tables t
       WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'
       ORDER BY table_name`,
    );
    const tables: Record<string, unknown[]> = {};
    for (const { name, scoped } of names.rows) {
      if (skippedTables.has(name)) continue;
      // ctid, not a column: a future table whose first column cannot be sorted (json) must not break the backup.
      const mine = onlyMine(scoped, isolated);
      tables[name] = (
        await client.query(`SELECT * FROM ${quote(name)} ${mine} ORDER BY ctid`)
      ).rows;
    }
    await client.query('COMMIT');
    return tables;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

// One row per check (status done) and one per skipped period (status skipped, with its reason). The amount shows
// only while the routine has a unit (an amount is hidden, not deleted, without one: decision on #276).
export async function listCheckExportRows(pool: Pool) {
  const { rows } = await pool.query(
    `SELECT date, routine, cadence, category, "checkedAt", status, amount, unit, reason
     FROM (
       SELECT routine_checks.period_start AS date, routines.name AS routine, routines.cadence,
         routines.category, routine_checks.checked_at AS "checkedAt", 'done' AS status,
         CASE WHEN routines.unit IS NULL THEN NULL ELSE routine_checks.amount END AS amount,
         routines.unit, NULL::text AS reason, routines.id AS "routineId"
       FROM routine_checks
       JOIN routines ON routines.id = routine_checks.routine_id
       UNION ALL
       SELECT routine_skips.period_start, routines.name, routines.cadence, routines.category,
         NULL::timestamptz, 'skipped', NULL::double precision, routines.unit,
         routine_skips.reason, routines.id
       FROM routine_skips
       JOIN routines ON routines.id = routine_skips.routine_id
     ) AS entries
     ORDER BY date, cadence, "routineId"`,
  );
  return rows;
}

export async function listDiaryExportRows(pool: Pool) {
  const { rows } = await pool.query(
    `SELECT entry_date AS date, body, good_note AS "goodNote", regret_note AS "regretNote",
       tomorrow_note AS "tomorrowNote", mood, energy, updated_at AS "updatedAt"
     FROM diary_entries ORDER BY entry_date`,
  );
  return rows;
}
