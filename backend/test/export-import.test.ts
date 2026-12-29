import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PoolClient } from 'pg';

import { restoreBackup } from '../src/data/export-import.js';

// A client that knows two tables and records what it was asked. The real SQL runs in the DB tests.
// `links` are the foreign keys it reports.
function fakeClient(links: { child: string; column: string; parent: string }[] = []) {
  const statements: string[] = [];
  const query = async (sql: string) => {
    statements.push(sql);
    if (sql.includes('information_schema.tables'))
      return { rows: [{ name: 'routines' }, { name: 'user_settings' }] };
    if (sql.includes('information_schema.columns'))
      return {
        rows: ['routines', 'user_settings'].map((table) => ({
          table,
          column: 'name',
          generated: false,
          identity: false,
        })),
      };
    if (sql.includes('pg_constraint')) return { rows: links };
    return { rows: [] };
  };
  return { client: { query } as unknown as PoolClient, statements };
}

const changes = (statements: string[]) =>
  statements.filter((sql) => /^\s*(DELETE|INSERT)/.test(sql));

test('a restore refuses a file with no tables before it changes anything (#524)', async () => {
  const { client, statements } = fakeClient();
  const reply = await restoreBackup(client, { version: 1, tables: {} });
  assert.deepEqual(reply, { status: 400, body: { error: 'The file holds no tables' } });
  assert.deepEqual(changes(statements), []);
});

test('a restore refuses a file that lacks a table and names it (#524)', async () => {
  const { client, statements } = fakeClient();
  const reply = await restoreBackup(client, { version: 1, tables: { routines: [] } });
  assert.equal(reply.status, 400);
  const body = reply.body as { error: string; missingTables: string[] };
  assert.match(body.error, /no data for these tables.*: user_settings$/);
  assert.deepEqual(body.missingTables, ['user_settings']);
  assert.deepEqual(changes(statements), []);
});

test('a restore accepts a table the file names as an empty list (#524)', async () => {
  const { client, statements } = fakeClient();
  const reply = await restoreBackup(client, {
    version: 1,
    tables: { routines: [{ name: 'Read' }], user_settings: [] },
  });
  assert.deepEqual(reply, {
    status: 200,
    body: { restored: { routines: 1, user_settings: 0 }, kept: [] },
  });
  assert.equal(changes(statements).length, 3);
});

test('keepMissing copies the rows of a missing table aside before the tables are emptied (#577)', async () => {
  const { client, statements } = fakeClient();
  const reply = await restoreBackup(
    client,
    { version: 1, tables: { routines: [{ name: 'Read' }] } },
    { keepMissing: true },
  );
  assert.deepEqual(reply, {
    status: 200,
    body: { restored: { routines: 1 }, kept: ['user_settings'] },
  });
  const at = (pattern: RegExp) => statements.findIndex((sql) => pattern.test(sql));
  const steps = [
    /^LOCK/,
    /^CREATE TEMP TABLE .*"user_settings"/,
    /^DELETE FROM "user_settings"/,
    /INTO "user_settings".*restore_kept_0/,
  ];
  const order = steps.map(at);
  assert.ok(!order.includes(-1), String(order));
  assert.deepEqual(
    order,
    [...order].sort((a, b) => a - b),
  );
});

test('a file whose rows belong to a table it lacks is damaged, and keepMissing does not accept it (#577)', async () => {
  const { client, statements } = fakeClient([
    { child: 'user_settings', column: 'name', parent: 'routines' },
  ]);
  const reply = await restoreBackup(
    client,
    { version: 1, tables: { user_settings: [{ name: 'Read' }] } },
    { keepMissing: true },
  );
  assert.equal(reply.status, 400);
  assert.match((reply.body as { error: string }).error, /not complete.*"routines"/);
  assert.deepEqual(changes(statements), []);
});
