import type { PoolClient } from 'pg';
import { z } from 'zod/v4';

import type { Reply } from '../transaction.js';

// The file GET /api/export writes: { version, exportedOn, tables }. Only its shape is fixed here; which tables and
// columns are allowed is read from the live database, so a table added by a later migration restores without a change.
export const backupFile = z.object({
  version: z.number(),
  exportedOn: z.string().optional(),
  tables: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
});

type TableInfo = {
  columns: Map<string, { generated: boolean; identity: boolean }>;
  /** Its foreign keys to other tables, one entry per column. */
  links: { column: string; parent: string }[];
};

// Bookkeeping of the migration runner; the export leaves it out, so the import never touches it.
export const skippedTables = new Set(['schema_migrations']);
export const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const refuse = (error: string, more: { missingTables?: string[] } = {}): Reply => ({
  status: 400,
  body: { error, ...more },
});

async function readSchema(client: PoolClient) {
  const tables = new Map<string, TableInfo>();
  const names = await client.query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  );
  for (const { name } of names.rows)
    if (!skippedTables.has(name)) tables.set(name, { columns: new Map(), links: [] });
  const columns = await client.query<{
    table: string;
    column: string;
    generated: boolean;
    identity: boolean;
  }>(
    `SELECT table_name AS table, column_name AS column,
       is_generated = 'ALWAYS' AS generated, is_identity = 'YES' AS identity
     FROM information_schema.columns WHERE table_schema = 'public'`,
  );
  for (const row of columns.rows)
    tables.get(row.table)?.columns.set(row.column, {
      generated: row.generated,
      identity: row.identity,
    });
  const links = await client.query<{ child: string; column: string; parent: string }>(
    `SELECT child.relname AS child, attname AS column, parent.relname AS parent FROM pg_constraint
     JOIN pg_class child ON child.oid = conrelid
     JOIN pg_class parent ON parent.oid = confrelid
     JOIN pg_namespace ns ON ns.oid = child.relnamespace
     JOIN pg_attribute ON attrelid = conrelid AND attnum = ANY (conkey)
     WHERE contype = 'f' AND ns.nspname = 'public'`,
  );
  for (const { child, column, parent } of links.rows)
    if (child !== parent && tables.has(parent)) tables.get(child)?.links.push({ column, parent });
  return tables;
}

// Parents before children, so every foreign key finds its row. A cycle (none exists today) falls back to name order.
function insertOrder(tables: Map<string, TableInfo>) {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const { parent } of tables.get(name)?.links ?? []) visit(parent);
    order.push(name);
  };
  for (const name of tables.keys()) visit(name);
  return order;
}

/** Why the file cannot be restored, or null. Reads only the file and the schema. */
function problem(file: z.infer<typeof backupFile>, schema: Map<string, TableInfo>) {
  if (file.version !== 1) return `Unsupported export version ${file.version}; expected 1`;
  if (Object.keys(file.tables).length === 0) return 'The file holds no tables';
  for (const [name, rows] of Object.entries(file.tables)) {
    const table = schema.get(name);
    if (!table) return `Unknown table "${name}"`;
    for (const row of rows)
      for (const key of Object.keys(row))
        if (!table.columns.has(key)) return `Unknown column "${key}" in table "${name}"`;
  }
  // An export names every table there was, empty ones as [], so an older file cannot point into a table it lacks.
  for (const [name, rows] of Object.entries(file.tables))
    for (const { column, parent } of schema.get(name)?.links ?? [])
      if (!Object.hasOwn(file.tables, parent) && rows.some((row) => (row[column] ?? null) !== null))
        return `The file is not complete: rows of "${name}" belong to "${parent}", which the file lacks`;
  return null;
}

const nameList = (names: string[]) => names.map((name) => `"${name}"`).join(', ');

/** The SQLSTATE of a database error, or '' for anything else. */
const sqlState = (error: unknown) => {
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : '';
};

/**
 * Copies the current rows of `names` aside, exactly as stored, and returns the copy's name by table. TRUNCATE has to
 * empty these tables too, because they refer to the ones being replaced. `row_security = off` makes the database refuse
 * the read instead of silently leaving out rows of other users. The lock keeps out rows saved in between.
 */
async function setAside(client: PoolClient, names: string[]) {
  const copies = new Map<string, string>();
  if (names.length === 0) return copies;
  await client.query(`LOCK TABLE ${names.map(quote).join(', ')} IN ACCESS EXCLUSIVE MODE`);
  await client.query('SET LOCAL row_security = off');
  for (const [index, name] of names.entries()) {
    const copy = `pg_temp.restore_kept_${index}`;
    await client.query(
      `CREATE TEMP TABLE restore_kept_${index} ON COMMIT DROP AS SELECT * FROM public.${quote(name)}`,
    );
    copies.set(name, copy);
  }
  await client.query('SET LOCAL row_security = on');
  return copies;
}

/**
 * Replaces every table with the file's rows (#406): checks the file against the live schema first, empties all
 * tables, inserts in foreign-key order and moves each identity sequence past its highest id. Runs in the caller's
 * transaction; any 400 reply makes it roll back, so a bad file changes nothing.
 *
 * An older export lacks the tables later migrations added. It is refused with their names (#524), unless `keepMissing`
 * says to go on: then those tables keep their current rows (#577). They go back in with the others, so the database
 * checks their foreign keys against the restored rows.
 */
export async function restoreBackup(
  client: PoolClient,
  file: z.infer<typeof backupFile>,
  { keepMissing = false } = {},
): Promise<Reply> {
  const schema = await readSchema(client);
  const reason = problem(file, schema);
  if (reason) return refuse(reason);
  const missing = [...schema.keys()].filter((name) => !Object.hasOwn(file.tables, name));
  if (missing.length > 0 && !keepMissing)
    return refuse(
      `The file has no data for these tables, as in an export made before they were added: ${missing.join(', ')}`,
      { missingTables: missing },
    );

  let copies: Map<string, string>;
  try {
    copies = await setAside(client, missing);
  } catch (error) {
    // insufficient_privilege: row-level security would hide rows from the copy.
    if (sqlState(error) === '42501')
      return refuse(`The current rows of ${nameList(missing)} cannot be kept: not all can be read`);
    throw error;
  }
  await client.query(`TRUNCATE ${[...schema.keys()].map(quote).join(', ')} RESTART IDENTITY`);
  const restored: Record<string, number> = {};
  for (const name of insertOrder(schema)) {
    const table = schema.get(name)!;
    const copy = copies.get(name);
    if (copy) {
      const list = [...table.columns]
        .filter(([, info]) => !info.generated)
        .map(([column]) => quote(column))
        .join(', ');
      try {
        await client.query(
          `INSERT INTO ${quote(name)} (${list}) OVERRIDING SYSTEM VALUE SELECT ${list} FROM ${copy}`,
        );
      } catch (error) {
        if (sqlState(error) !== '23503') throw error;
        const parents = [...new Set(table.links.map(({ parent }) => parent))];
        return refuse(
          `The current rows of "${name}" cannot be kept: some belong to rows of ${nameList(parents)} that the file does not have. Nothing was changed`,
        );
      }
      continue;
    }
    const rows = file.tables[name] ?? [];
    restored[name] = rows.length;
    if (rows.length === 0) continue;
    const used = [...table.columns].filter(
      ([column, info]) => !info.generated && rows.some((row) => column in row),
    );
    if (used.length === 0) continue;
    const list = used.map(([column]) => quote(column)).join(', ');
    try {
      // json_populate_recordset reads each value as its column's type, so dates, numbers and jsonb come back as stored.
      await client.query(
        `INSERT INTO ${quote(name)} (${list}) OVERRIDING SYSTEM VALUE
         SELECT ${list} FROM json_populate_recordset(NULL::${quote(name)}, $1::json)`,
        [JSON.stringify(rows)],
      );
    } catch (error) {
      // Class 22 (bad value) and 23 (constraint): the file does not fit the data model.
      if (/^2[23]/.test(sqlState(error)))
        return refuse(`Table "${name}" has rows the database refuses: ${(error as Error).message}`);
      throw error;
    }
  }
  for (const [name, table] of schema)
    for (const [column, info] of table.columns)
      if (info.identity)
        await client.query(
          `SELECT setval(pg_get_serial_sequence($1, $2), COALESCE(max(${quote(column)}), 0) + 1, false) FROM ${quote(name)}`,
          [quote(name), column],
        );
  return { status: 200, body: { restored, kept: missing } };
}
