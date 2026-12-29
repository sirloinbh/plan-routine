import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { operations } from '../src/openapi.js';
import { withApi } from './helpers.js';
import { must } from './must.js';
import { expectResponse } from './standard/response.js';

// Fake pool that answers queries in order and records them. The real SQL runs in the DB tests.
function scriptedPool(...results: { rows: unknown[] }[]) {
  const queries: { sql: string; params: unknown[] }[] = [];
  const pool = {
    query: async (sql: string, params: unknown[] = []) => {
      queries.push({ sql, params });
      return results.shift() ?? { rows: [] };
    },
  } as unknown as Pool;
  return { pool, queries };
}

const wake = {
  id: 1,
  name: 'Wake at 6',
  cadence: 'daily',
  category: 'wake',
  sortOrder: 0,
  projectLinkId: null,
  weekdays: null,
  timesPerWeek: null,
  unit: null,
  targetAmount: null,
};

test('creating a routine records first use, then appends it to its category', async () => {
  const { pool, queries } = scriptedPool({ rows: [wake] });
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/routines', {
        method: 'POST',
        body: { name: ' Wake at 6 ', cadence: 'daily', category: 'wake' },
      });
      assert.equal(status, 201);
      expectResponse(operations, 'POST /api/routines', { status, data });
      assert.deepEqual(data['routine'], wake);
    },
    { today: () => '2026-10-22' },
  );
  // One statement records first use and inserts the routine, so both commit or neither does.
  assert.equal(queries.length, 1);
  assert.deepEqual(must(queries[0]).params, [
    'Wake at 6',
    'daily',
    'wake',
    'routine_anchor_date',
    '2026-10-22',
    null,
    null,
    null,
    null,
  ]);
});

test('invalid routine input is rejected with English messages before any query', async () => {
  const { pool, queries } = scriptedPool();
  await withApi(pool, async (call) => {
    const empty = await call('/api/routines', {
      method: 'POST',
      body: { name: '  ', cadence: 'daily', category: 'wake' },
    });
    assert.equal(empty.status, 400);
    assert.equal(empty.data['error'], 'Enter a routine name');
    const noCategory = await call('/api/routines', {
      method: 'POST',
      body: { name: 'Exercise', cadence: 'daily' },
    });
    assert.equal(noCategory.data['error'], 'Choose a category for a daily routine');
    const noBody = await call('/api/routines', { method: 'POST' });
    assert.equal(noBody.status, 400);
    assert.match(String(noBody.data['error']), /Enter a routine name/);
  });
  assert.equal(queries.length, 0);
});

test('renaming trims the name and a missing routine is an English 404', async () => {
  const { pool, queries } = scriptedPool(
    { rows: [{ ...wake, name: 'Wake at 6:30' }] },
    { rows: [] },
  );
  await withApi(pool, async (call) => {
    const renamed = await call('/api/routines/1', {
      method: 'PATCH',
      body: { name: ' Wake at 6:30 ' },
    });
    assert.equal(renamed.status, 200);
    expectResponse(operations, 'PATCH /api/routines/:id', renamed);
    assert.equal((renamed.data['routine'] as { name: string }).name, 'Wake at 6:30');
    const missing = await call('/api/routines/99', { method: 'PATCH', body: { name: 'Exercise' } });
    assert.equal(missing.status, 404);
    assert.equal(missing.data['error'], 'Routine not found');
  });
  assert.deepEqual(must(queries[0]).params, ['Wake at 6:30', 1]);
});

test('a daily routine moves to another category; a weekly one is refused (#546)', async () => {
  let cadence = 'daily';
  const updates: unknown[][] = [];
  const query = async (sql: string, params: unknown[] = []) => {
    if (sql.includes('FOR UPDATE'))
      return { rows: params[0] === 1 ? [{ cadence, weekdays: null, timesPerWeek: null }] : [] };
    if (!sql.startsWith('UPDATE routines')) return { rows: [] };
    updates.push(params);
    return { rows: [{ ...wake, category: params[2] }] };
  };
  const pool = { query, connect: async () => ({ query, release() {} }) } as unknown as Pool;
  await withApi(pool, async (call) => {
    const patch = (id: number, category: unknown) =>
      call(`/api/routines/${id}`, { method: 'PATCH', body: { name: 'Stretch', category } });
    const moved = await patch(1, 'exercise');
    assert.equal(moved.status, 200);
    expectResponse(operations, 'PATCH /api/routines/:id', moved);
    assert.equal((moved.data['routine'] as { category: string }).category, 'exercise');
    assert.equal((await patch(99, 'exercise')).status, 404);
    const unknown = await patch(1, 'sleep');
    assert.equal(unknown.status, 400);
    assert.equal(unknown.data['error'], 'Invalid daily routine category');
    cadence = 'weekly';
    const weekly = await patch(1, 'exercise');
    assert.equal(weekly.status, 400);
    assert.equal(weekly.data['error'], 'Only daily routines can have a category');
  });
  assert.deepEqual(updates, [['Stretch', 1, 'exercise']]);
});

test('archiving a missing routine is an English 404', async () => {
  const { pool } = scriptedPool({ rows: [] });
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/routines/5/archive', { method: 'POST' });
    assert.equal(status, 404);
    assert.equal(data['error'], 'Routine not found');
  });
});

test('restoring puts an archived routine back, and a missing or active one is an English 404 (#413)', async () => {
  const { pool, queries } = scriptedPool({ rows: [wake] }, { rows: [] });
  await withApi(pool, async (call) => {
    const restored = await call('/api/routines/1/restore', { method: 'POST' });
    assert.equal(restored.status, 200);
    expectResponse(operations, 'POST /api/routines/:id/restore', restored);
    assert.deepEqual(restored.data['routine'], wake);
    const again = await call('/api/routines/1/restore', { method: 'POST' });
    assert.equal(again.status, 404);
    assert.equal(again.data['error'], 'Routine not found');
    const badId = await call('/api/routines/abc/restore', { method: 'POST' });
    assert.equal(badId.status, 400);
  });
  assert.equal(queries.length, 2);
  assert.match(must(queries[0]).sql, /archived_at IS NOT NULL/);
  assert.deepEqual(must(queries[0]).params, [1]);
});

test('bad ids, directions and cadences are English 400s', async () => {
  const { pool, queries } = scriptedPool();
  await withApi(pool, async (call) => {
    const badId = await call('/api/routines/abc', { method: 'PATCH', body: { name: 'Exercise' } });
    assert.equal(badId.status, 400);
    assert.equal(badId.data['error'], 'Invalid routine ID');
    const badDirection = await call('/api/routines/1/move', {
      method: 'POST',
      body: { direction: 'left' },
    });
    assert.equal(badDirection.status, 400);
    assert.equal(badDirection.data['error'], 'Send a direction (up or down) or a position');
    for (const position of [-1, 1.5, '2', 1000]) {
      const bad = await call('/api/routines/1/move', { method: 'POST', body: { position } });
      assert.equal(bad.status, 400, `position ${position}`);
    }
    const badCadence = await call('/api/routines?cadence=monthly');
    assert.equal(badCadence.status, 400);
    assert.equal(
      badCadence.data['error'],
      'Routine cadence must be daily, weekly, four-week, or twelve-week',
    );
  });
  assert.equal(queries.length, 0);
});

test('the list can be filtered by cadence', async () => {
  const { pool, queries } = scriptedPool({ rows: [wake] });
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/routines?cadence=daily');
    assert.equal(status, 200);
    expectResponse(operations, 'GET /api/routines', { status, data });
    assert.deepEqual(data['routines'], [wake]);
  });
  assert.deepEqual(must(queries[0]).params, ['daily']);
});

test('a project deleted while the link is saved answers 404, not 500', async () => {
  const pool = {
    query: async () => {
      throw Object.assign(new Error('violates foreign key constraint'), { code: '23503' });
    },
  } as unknown as Pool;
  await withApi(pool, async (call) => {
    const { status, data } = await call('/api/routines/1/project-link', {
      method: 'PUT',
      body: { projectLinkId: 5 },
    });
    assert.equal(status, 404);
    assert.equal(data['error'], 'Routine or project not found');
  });
});

test('a weekday or times-per-week schedule is stored sorted, and every day means none', async () => {
  const { pool, queries } = scriptedPool({ rows: [wake] }, { rows: [wake] }, { rows: [wake] });
  await withApi(
    pool,
    async (call) => {
      const post = (body: unknown) => call('/api/routines', { method: 'POST', body });
      assert.equal(
        (
          await post({
            name: 'Run',
            cadence: 'daily',
            category: 'exercise',
            weekdays: [5, 1, 3, 1],
          })
        ).status,
        201,
      );
      assert.equal(
        (
          await post({
            name: 'Run',
            cadence: 'daily',
            category: 'exercise',
            weekdays: [0, 1, 2, 3, 4, 5, 6],
          })
        ).status,
        201,
      );
      assert.equal((await post({ name: 'Read', cadence: 'weekly', timesPerWeek: 3 })).status, 201);
    },
    { today: () => '2026-10-22' },
  );
  assert.deepEqual(
    queries.map((query) => query.params.slice(5, 7)),
    [
      [[1, 3, 5], null],
      [null, null],
      [null, 3],
    ],
  );
});

test('a schedule on the wrong cadence or with bad values is an English 400 before any query', async () => {
  const { pool, queries } = scriptedPool();
  await withApi(pool, async (call) => {
    const post = (body: unknown) => call('/api/routines', { method: 'POST', body });
    const cases: [unknown, string][] = [
      [{ name: 'A', cadence: 'weekly', weekdays: [1] }, 'Only daily routines can have weekdays'],
      [
        { name: 'A', cadence: 'daily', category: 'wake', weekdays: [] },
        'Choose at least one weekday',
      ],
      [
        { name: 'A', cadence: 'daily', category: 'wake', weekdays: [7] },
        'Weekdays must be numbers from 0 to 6',
      ],
      [
        { name: 'A', cadence: 'daily', category: 'wake', timesPerWeek: 3 },
        'Only weekly routines can have times per week',
      ],
      [
        { name: 'A', cadence: 'weekly', timesPerWeek: 1 },
        'Times per week must be a number from 2 to 7',
      ],
      [
        { name: 'A', cadence: 'weekly', timesPerWeek: 8 },
        'Times per week must be a number from 2 to 7',
      ],
    ];
    for (const [body, message] of cases) {
      const { status, data } = await post(body);
      assert.equal(status, 400, message);
      assert.equal(data['error'], message);
    }
  });
  assert.equal(queries.length, 0);
});

test('a unit and a target are stored with the routine; a target needs a unit (#246)', async () => {
  const { pool, queries } = scriptedPool({ rows: [wake] });
  await withApi(
    pool,
    async (call) => {
      const post = (body: unknown) => call('/api/routines', { method: 'POST', body });
      const ok = await post({
        name: 'Read',
        cadence: 'daily',
        category: 'reading',
        unit: ' pages ',
        targetAmount: 20,
      });
      assert.equal(ok.status, 201);
      const cases: [unknown, string][] = [
        [
          { name: 'A', cadence: 'daily', category: 'reading', targetAmount: 20 },
          'Enter a unit for the target',
        ],
        [
          { name: 'A', cadence: 'daily', category: 'reading', unit: '   ' },
          'Enter a unit, such as pages or minutes',
        ],
        [
          { name: 'A', cadence: 'daily', category: 'reading', unit: 'x'.repeat(21) },
          'The unit must be 20 characters or fewer',
        ],
        [
          { name: 'A', cadence: 'daily', category: 'reading', unit: 'pages', targetAmount: 0 },
          'The target must be a number above 0',
        ],
      ];
      for (const [body, message] of cases) {
        const { status, data } = await post(body);
        assert.equal(status, 400, message);
        assert.equal(data['error'], message);
      }
    },
    { today: () => '2026-10-22' },
  );
  assert.equal(queries.length, 1);
  assert.deepEqual(must(queries[0]).params.slice(7), ['pages', 20]);
});

test('archived=true lists the archived routines; another value is a 400 (#543)', async () => {
  const { pool, queries } = scriptedPool({ rows: [wake] });
  await withApi(pool, async (call) => {
    const list = await call('/api/routines?cadence=daily&archived=true');
    assert.equal(list.status, 200);
    assert.deepEqual(list.data['routines'], [wake]);
    const bad = await call('/api/routines?archived=yes');
    assert.equal(bad.status, 400);
    assert.equal(bad.data['error'], 'archived must be true or false');
  });
  assert.equal(queries.length, 1);
  assert.match(must(queries[0]).sql, /archived_at IS NOT NULL/);
  assert.deepEqual(must(queries[0]).params, ['daily']);
});
