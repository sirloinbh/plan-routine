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
  deps: string[];
};

// Bookkeeping of the migration runner; the export leaves it out, so the import never touches it.
export const skippedTables = new Set(['schema_migrations']);
export const quote = (name: string) => `"${name.replaceAll('"', '""')}"`;
const refuse = (error: string): Reply => ({ status: 400, body: { error } });

async function readSchema(client: PoolClient) {
  const tables = new Map<string, TableInfo>();
  const names = await client.query<{ name: string }>(
    `SELECT table_name AS name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`,
  );
  for (const { name } of names.rows)
    if (!skippedTables.has(name)) tables.set(name, { columns: new Map(), deps: [] });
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
  const links = await client.query<{ child: string; parent: string }>(
    `SELECT child.relname AS child, parent.relname AS parent FROM pg_constraint
     JOIN pg_class child ON child.oid = conrelid
     JOIN pg_class parent ON parent.oid = confrelid
     JOIN pg_namespace ns ON ns.oid = child.relnamespace
     WHERE contype = 'f' AND ns.nspname = 'public'`,
  );
  for (const { child, parent } of links.rows)
    if (child !== parent && tables.has(parent)) tables.get(child)?.deps.push(parent);
  return tables;
}

// Parents before children, so every foreign key finds its row. A cycle (none exists today) falls back to name order.
function insertOrder(tables: Map<string, TableInfo>) {
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    for (const parent of tables.get(name)?.deps ?? []) visit(parent);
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
  // The restore empties every table, so a table the file does not name would lose its rows unnoticed (#524). An
  // export always names every table, empty ones as []; an older file lacks the tables later migrations added.
  const missing = [...schema.keys()].filter((name) => !Object.hasOwn(file.tables, name));
  if (missing.length > 0)
    return `The file lacks these tables, and restoring it would delete their data: ${missing.join(', ')}. To restore anyway, add each one to "tables" in the file as an empty list, for example "${missing[0]}": []`;
  return null;
}

/**
 * Replaces every table with the file's rows (#406): checks the file against the live schema first, empties all
 * tables, inserts in foreign-key order and moves each identity sequence past its highest id. Runs in the caller's
 * transaction; any 400 reply makes it roll back, so a bad file changes nothing.
 */
export async function restoreBackup(
  client: PoolClient,
  file: z.infer<typeof backupFile>,
): Promise<Reply> {
  const schema = await readSchema(client);
  const reason = problem(file, schema);
  if (reason) return refuse(reason);

  await client.query(`TRUNCATE ${[...schema.keys()].map(quote).join(', ')} RESTART IDENTITY`);
  const restored: Record<string, number> = {};
  for (const name of insertOrder(schema)) {
    const rows = file.tables[name] ?? [];
    restored[name] = rows.length;
    if (rows.length === 0) continue;
    const table = schema.get(name)!;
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
      const code = (error as { code?: unknown }).code;
      // Class 22 (bad value) and 23 (constraint): the file does not fit the data model.
      if (typeof code === 'string' && (code.startsWith('22') || code.startsWith('23')))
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
  return { status: 200, body: { restored } };
}
