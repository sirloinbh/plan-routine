import type { Server } from 'node:http';

import { Pool } from 'pg';

import { createApp } from '../src/app.js';
import { operations } from '../src/openapi.js';
import { expectResponse } from './standard/response.js';

const closeServer = (server: Server) =>
  new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );

// fetch refuses some ports ("bad port"), all of them 10080 or lower, and Windows can hand those out
// for port 0. Without this a test fails now and then for no reason of its own.
const highestRefusedPort = 10080;

async function listen(app: ReturnType<typeof createApp>) {
  for (;;) {
    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('No TCP address');
    if (address.port > highestRefusedPort) return { server, port: address.port };
    await closeServer(server);
  }
}

const documented = Object.keys(operations).map((route) => {
  const [method, path = ''] = route.split(' ');
  return { route, method, pattern: new RegExp(`^${path.replace(/:\w+/g, '[^/]+')}$`) };
});

// With a real database every success answer is also checked against the operation table, so a renamed column or field
// fails in the DB tests of any route that has a `response` (#554). A fake pool answers with rows a test made up; those
// tests call expectResponse themselves where the rows are complete.
function checkAnswer(method: string, url: string, answer: { status: number; data: unknown }) {
  const path = url.replace(/\?.*$/, '');
  // A fixed path (/api/goals/reviews) comes before one with a parameter (/api/goals/:id).
  const found = documented
    .filter((entry) => entry.method === method && entry.pattern.test(path))
    .sort((a, b) => Number(a.route.includes(':')) - Number(b.route.includes(':')))[0];
  if (found && answer.status < 400) expectResponse(operations, found.route, answer);
}

export async function withApi(
  pool: Pool,
  run: (
    call: (
      path: string,
      request?: {
        method: string;
        body?: unknown;
        raw?: string;
        contentType?: string;
        /** Extra request headers, for example an `Idempotency-Key`. */
        headers?: Record<string, string>;
      },
    ) => Promise<{
      status: number;
      data: Record<string, unknown>;
      headers: Headers;
      /** The body as text, for a download such as a CSV (`data` is then empty). */
      text: string;
    }>,
  ) => Promise<void>,
  options: NonNullable<Parameters<typeof createApp>[1]> = {},
) {
  const { server, port } = await listen(createApp(pool, options));
  try {
    await run(async (path, request) => {
      const headers =
        request?.body === undefined && request?.raw === undefined
          ? request?.headers
          : {
              'Content-Type': request.contentType ?? 'application/json',
              ...request.headers,
            };
      const body =
        request?.raw ?? (request?.body === undefined ? undefined : JSON.stringify(request.body));
      const response = await fetch(`http://127.0.0.1:${port}${path}`, {
        ...(request?.method === undefined ? {} : { method: request.method }),
        ...(headers === undefined ? {} : { headers }),
        ...(body === undefined ? {} : { body }),
      });
      const text = await response.text();
      const isJson = (response.headers.get('content-type') ?? '').includes('json');
      const data = isJson ? (JSON.parse(text) as Record<string, unknown>) : {};
      if (pool instanceof Pool)
        checkAnswer(request?.method ?? 'GET', path, { status: response.status, data });
      return {
        status: response.status,
        data,
        headers: response.headers,
        text,
      };
    });
  } finally {
    await closeServer(server);
  }
}
