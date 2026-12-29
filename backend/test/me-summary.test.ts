import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';

import { createAuthMiddleware } from '@sirloinbh/auth-client';
import type { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { operations } from '../src/openapi.js';
import { listenLocally } from './standard/api.js';
import { expectResponse } from './standard/response.js';

// #1600: the account center's summary. A fake auth service and a fake pool record what is asked; the database's own
// isolation (row-level security) is tested in user-scope.integration.test.ts.
const users: Record<string, { id: string; email: string; name: string; image: null }> = {
  a: { id: 'user-a', email: 'a@example.com', name: 'A', image: null },
  b: { id: 'user-b', email: 'b@example.com', name: 'B', image: null },
};

async function withApi(
  run: (base: string, root: string, seen: { text: string; values?: unknown[] }[]) => Promise<void>,
  meSummaryToken?: string,
) {
  const seen: { text: string; values?: unknown[] }[] = [];
  const auth = createAuthMiddleware({
    authUrl: 'http://shared-auth-api:3110',
    fetch: async (_url, init) => {
      const cookie = (init?.['headers'] as Record<string, string> | undefined)?.['cookie'] ?? '';
      const who = /sirloinbh\.session_token=(\w)/.exec(cookie)?.[1];
      return { ok: true, status: 200, json: async () => (who ? { user: users[who] } : null) };
    },
  });
  const client = {
    query: async (text: string, values?: unknown[]) => {
      seen.push(values ? { text, values } : { text });
      return { rows: [{ n: 2, last: new Date('2026-12-01T00:00:00Z') }] };
    },
    release: () => undefined,
  };
  const pool = { query: client.query, connect: async () => client } as unknown as Pool;
  const server = createServer(createApp(pool, { auth, meSummaryToken }));
  const port = await listenLocally(server);
  try {
    await run(`http://127.0.0.1:${port}/api`, `http://127.0.0.1:${port}`, seen);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

const cookie = (who: string) => ({ headers: { cookie: `sirloinbh.session_token=${who}` } });

test('the summary needs a session and counts only the caller’s rows, never their content', async () => {
  await withApi(async (base, _root, seen) => {
    assert.equal((await fetch(`${base}/me/summary`)).status, 401);
    assert.equal(seen.length, 0, 'no session, no query');

    const response = await fetch(`${base}/me/summary`, cookie('a'));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const body = (await response.json()) as {
      app: string;
      total: number;
      lastActivityAt: string | null;
      tables: { table: string; count: number }[];
    };
    expectResponse(operations, 'GET /api/me/summary', { status: response.status, data: body });
    const me = await fetch(`${base}/me`, cookie('a'));
    expectResponse(operations, 'GET /api/me', { status: me.status, data: await me.json() });
    assert.equal(body.app, 'plan-routine');
    assert.deepEqual(
      body.tables.map((row) => row.table),
      ['routines', 'diary_entries', 'project_links', 'weekly_reviews', 'plans', 'mandalarts'],
    );
    assert.equal(body.total, 12);
    assert.equal(body.lastActivityAt, '2026-12-01T00:00:00.000Z');

    const counts = seen.filter((q) => /count\(\*\)/.test(q.text));
    assert.equal(counts.length, 6);
    for (const q of counts) {
      assert.match(q.text, /WHERE user_id = \$1/);
      assert.deepEqual(q.values, ['user-a']);
    }
    assert.ok(seen.some((q) => q.values?.[0] === 'app.user_id' && q.values[1] === 'user-a'));

    seen.length = 0;
    await fetch(`${base}/me/summary`, cookie('b'));
    assert.ok(
      seen.filter((q) => /count\(\*\)/.test(q.text)).every((q) => q.values?.[0] === 'user-b'),
    );
  });
});

test('the service route does not exist without a token, and needs it when one is set', async () => {
  await withApi(async (_base, root) => {
    const none = await fetch(`${root}/internal/users/user-a/summary`);
    assert.equal(none.status, 404);
  });
  await withApi(async (_base, root, seen) => {
    assert.equal((await fetch(`${root}/internal/users/user-a/summary`)).status, 401);
    const wrong = await fetch(`${root}/internal/users/user-a/summary`, {
      headers: { authorization: 'Bearer wrong' },
    });
    assert.equal(wrong.status, 401);
    const ok = await fetch(`${root}/internal/users/user-a/summary`, {
      headers: { authorization: 'Bearer service-secret' },
    });
    assert.equal(ok.status, 200);
    assert.ok(seen.some((q) => q.values?.[0] === 'user-a'));
  }, 'service-secret');
});
