import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { requireTestRole } from './db-helpers.js';

const roleThat = (isolated: boolean) =>
  ({ query: async () => ({ rows: [{ isolated }] }) }) as unknown as Pick<Pool, 'query'>;

test('a test role that obeys row-level security stops with a message that says what to do (#552)', async () => {
  await assert.rejects(requireTestRole(roleThat(true)), /database\/README\.md/);
  await requireTestRole(roleThat(false));
});
