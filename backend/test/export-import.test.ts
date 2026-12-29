import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PoolClient } from 'pg';

import { restoreBackup } from '../src/data/export-import.js';

// A client that knows two tables and records what it was asked. The real SQL runs in the DB tests.
function fakeClient() {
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
    return { rows: [] };
  };
  return { client: { query } as unknown as PoolClient, statements };
}

const changes = (statements: string[]) =>
  statements.filter((sql) => /^\s*(TRUNCATE|INSERT)/.test(sql));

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
  assert.match((reply.body as { error: string }).error, /delete their data: user_settings\./);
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
    body: { restored: { routines: 1, user_settings: 0 } },
  });
  assert.equal(changes(statements).length, 2);
});
