import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createAuthMiddleware } from '@sirloinbh/auth-client';
import type { Pool } from 'pg';

import { createApp } from '../src/app.js';

// #126: the shared sign-in guards /api. A fake auth service stands in for sirloinbh/shared-auth
// and a fake pool for PostgreSQL, so these run without either.
const user = { id: 'u1', email: 'me@example.com', name: 'Me', image: null };

async function withApi(run: (base: string, sessionChecks: () => number) => Promise<void>) {
  let checks = 0;
  const auth = createAuthMiddleware({
    authUrl: 'http://shared-auth-api:3110',
    fetch: async (_url, init) => {
      checks++;
      const cookie = (init?.['headers'] as Record<string, string> | undefined)?.['cookie'] ?? '';
      const ok = cookie.includes('sirloinbh.session_token=good');
      return { ok: true, status: 200, json: async () => (ok ? { user } : null) };
    },
  });
  const client = { query: async () => ({ rows: [] }), release: () => undefined };
  const pool = { query: client.query, connect: async () => client } as unknown as Pool;
  const server = createApp(pool, { auth }).listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  try {
    await run(`http://127.0.0.1:${address.port}/api`, () => checks);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

const signedIn = { headers: { cookie: 'sirloinbh.session_token=good' } };

test('without a session every /api path but /api/health is 401', async () => {
  await withApi(async (base, checks) => {
    assert.equal((await fetch(`${base}/health`)).status, 200);
    const paths = ['/me', '/project-links', '/goals', '/routines', '/records', '/no-such-path'];
    for (const path of paths) {
      const response = await fetch(`${base}${path}`);
      assert.equal(response.status, 401, path);
      assert.deepEqual(await response.json(), { error: 'unauthorized' });
    }
    assert.equal(checks(), 0, 'no cookie, so the auth service is not asked');
    assert.equal(
      (
        await fetch(`${base}/project-links`, {
          headers: { cookie: 'sirloinbh.session_token=bad' },
        })
      ).status,
      401,
    );
  });
});

test('/api/health stays public with auth on: 200 with no session and no auth-service call', async () => {
  await withApi(async (base, checks) => {
    const response = await fetch(`${base}/health`);
    assert.equal(response.status, 200);
    assert.equal(((await response.json()) as { ok: boolean }).ok, true);
    assert.equal(checks(), 0);
  });
});

test('with a session the API answers and /api/me returns the user', async () => {
  await withApi(async (base) => {
    const me = await fetch(`${base}/me`, signedIn);
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), {
      user: {
        ...user,
        role: 'user',
        plan: 'free',
        timeZone: 'Asia/Seoul',
        locale: 'ko',
        consentVersion: null,
      },
    });
    assert.equal((await fetch(`${base}/project-links`, signedIn)).status, 200);
  });
});
