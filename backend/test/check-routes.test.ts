import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Pool } from 'pg';

import { operations } from '../src/openapi.js';
import { withApi } from './helpers.js';
import { must } from './must.js';
import { expectResponse } from './standard/response.js';

// Fake pool that answers by matching the SQL and records every query. The real SQL runs in the DB
// tests. An empty `routine` stands for a routine that is missing or archived.
function fakePool(routine: { cadence: string } | null = { cadence: 'daily' }) {
  const queries: { sql: string; params: unknown[] }[] = [];
  const query = async (sql: string, params: unknown[] = []) => {
    queries.push({ sql, params });
    if (sql.includes('app_settings')) return { rows: [{ value: '2026-10-18' }] };
    if (sql.includes('FOR UPDATE')) return { rows: routine ? [routine] : [] };
    if (sql.includes('EXISTS')) return { rows: [wake] };
    return { rows: [] };
  };
  const pool = {
    query,
    connect: async () => ({ query, release() {} }),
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
  checked: true,
  amount: null,
  weekChecks: null,
  skipped: false,
  skipReason: null,
  linkName: null,
  linkUrl: null,
};
const today = () => '2026-10-22';
const issued = (queries: { sql: string; params: unknown[] }[], word: string) =>
  queries.filter((query) => query.sql.includes(word));

test('the checklist defaults to today and links only to dates in the editable range', async () => {
  const { pool, queries } = fakePool();
  await withApi(
    pool,
    async (call) => {
      const todayList = await call('/api/checklist');
      assert.equal(todayList.status, 200);
      expectResponse(operations, 'GET /api/checklist', todayList);
      assert.deepEqual(todayList.data, {
        date: '2026-10-22',
        today: '2026-10-22',
        previousDate: '2026-10-21',
        nextDate: null,
        period: { start: '2026-10-22', end: '2026-10-22' },
        remainingDays: 0,
        endsSoon: true,
        items: [wake],
      });
      const oldest = await call('/api/checklist?date=2026-10-15');
      assert.equal(oldest.data['previousDate'], null);
      assert.equal(oldest.data['nextDate'], '2026-10-16');
    },
    { today },
  );
  assert.deepEqual(must(issued(queries, 'EXISTS')[0]).params, [
    'daily',
    '2026-10-22',
    '2026-10-22',
    '2026-10-22',
  ]);
});

test('the checklist finds checks of longer cadences by their period start', async () => {
  const { pool, queries } = fakePool();
  await withApi(
    pool,
    async (call) => {
      const { data } = await call('/api/checklist?cadence=weekly&date=2026-10-22');
      assert.deepEqual(data['period'], { start: '2026-10-18', end: '2026-10-24' });
    },
    { today },
  );
  assert.deepEqual(must(issued(queries, 'EXISTS')[0]).params, [
    'weekly',
    '2026-10-18',
    '2026-10-22',
    '2026-10-24',
  ]);
});

test('a four-week period reports the days left and its last 7 days', async () => {
  // The fake anchor is Sunday 2026-10-18, so the period runs to 2026-11-14.
  for (const [current, start, remainingDays, endsSoon] of [
    ['2026-10-22', '2026-10-18', 23, false],
    ['2026-11-07', '2026-10-18', 7, false],
    ['2026-11-08', '2026-10-18', 6, true],
    ['2026-11-14', '2026-10-18', 0, true],
    ['2026-11-15', '2026-11-15', 27, false],
  ] as const) {
    const { pool } = fakePool();
    await withApi(
      pool,
      async (call) => {
        const { data } = await call('/api/checklist?cadence=four_week');
        assert.equal((data['period'] as { start: string }).start, start, current);
        assert.equal(data['remainingDays'], remainingDays, current);
        assert.equal(data['endsSoon'], endsSoon, current);
      },
      { today: () => current },
    );
  }
});

test('a period already over has no days left and does not end soon', async () => {
  const { pool } = fakePool();
  await withApi(
    pool,
    async (call) => {
      const { data } = await call('/api/checklist?cadence=weekly&date=2026-11-14');
      assert.deepEqual(data['period'], { start: '2026-11-08', end: '2026-11-14' });
      assert.equal(data['remainingDays'], 0);
      assert.equal(data['endsSoon'], false);
    },
    { today: () => '2026-11-15' },
  );
});

test('dates outside the editable range are English 400s before any query', async () => {
  const { pool, queries } = fakePool();
  await withApi(
    pool,
    async (call) => {
      for (const request of [
        { path: '/api/routines/1/checks/2026-10-23', method: 'PUT' },
        { path: '/api/routines/1/checks/2026-10-23', method: 'DELETE' },
        { path: '/api/checklist?date=2026-10-23', method: 'GET' },
      ]) {
        const future = await call(request.path, { method: request.method });
        assert.equal(future.status, 400);
        assert.equal(future.data['error'], 'Future dates cannot be checked');
      }
      for (const request of [
        { path: '/api/routines/1/checks/2026-10-14', method: 'PUT' },
        { path: '/api/routines/1/checks/2026-10-14', method: 'DELETE' },
        { path: '/api/checklist?date=2026-10-14', method: 'GET' },
      ]) {
        const old = await call(request.path, { method: request.method });
        assert.equal(old.status, 400);
        assert.equal(old.data['error'], 'You can only check today and the 7 days before it');
      }
    },
    { today },
  );
  assert.equal(queries.length, 0);
});

test('today and the date seven days ago can both be checked', async () => {
  for (const date of ['2026-10-22', '2026-10-15']) {
    const { pool, queries } = fakePool();
    await withApi(
      pool,
      async (call) => {
        const { status, data } = await call(`/api/routines/1/checks/${date}`, { method: 'PUT' });
        assert.equal(status, 200);
        expectResponse(operations, 'PUT /api/routines/:id/checks/:date', { status, data });
        assert.deepEqual(data, {
          routineId: 1,
          date,
          period: { start: date, end: date },
          checked: true,
        });
      },
      { today },
    );
    assert.deepEqual(must(issued(queries, 'INSERT INTO routine_checks')[0]).params, [
      1,
      date,
      null,
      false,
    ]);
    assert.equal(issued(queries, 'COMMIT').length, 1);
  }
});

test('a check records first use and is stored under the start of its period', async () => {
  const { pool, queries } = fakePool({ cadence: 'four_week' });
  await withApi(
    pool,
    async (call) => {
      const { data } = await call('/api/routines/1/checks/2026-10-22', { method: 'PUT' });
      assert.deepEqual(data['period'], { start: '2026-10-18', end: '2026-11-14' });
    },
    { today },
  );
  // The stored date is read with a SELECT, so nothing is offered or written (#153).
  assert.deepEqual(must(issued(queries, 'app_settings')[0]).params, ['routine_anchor_date']);
  assert.equal(issued(queries, 'INSERT INTO app_settings').length, 0);
  assert.deepEqual(must(issued(queries, 'INSERT INTO routine_checks')[0]).params, [
    1,
    '2026-10-18',
    null,
    false,
  ]);
});

test('unchecking deletes the check of that period', async () => {
  const { pool, queries } = fakePool();
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/routines/1/checks/2026-10-22', {
        method: 'DELETE',
      });
      assert.equal(status, 200);
      expectResponse(operations, 'DELETE /api/routines/:id/checks/:date', { status, data });
      assert.equal(data['checked'], false);
    },
    { today },
  );
  assert.deepEqual(must(issued(queries, 'DELETE FROM routine_checks')[0]).params, [
    1,
    '2026-10-22',
  ]);
});

test('a missing or archived routine is an English 404 and writes no check', async () => {
  const { pool, queries } = fakePool(null);
  await withApi(
    pool,
    async (call) => {
      const { status, data } = await call('/api/routines/9/checks/2026-10-22', { method: 'PUT' });
      assert.equal(status, 404);
      assert.equal(data['error'], 'Routine not found');
    },
    { today },
  );
  assert.equal(issued(queries, 'routine_checks').length, 0);
  assert.equal(issued(queries, 'app_settings').length, 0);
  assert.equal(issued(queries, 'ROLLBACK').length, 1);
  assert.equal(issued(queries, 'COMMIT').length, 0);
});

test('bad ids, dates and cadences are English 400s', async () => {
  const { pool, queries } = fakePool();
  await withApi(
    pool,
    async (call) => {
      const badId = await call('/api/routines/abc/checks/2026-10-22', { method: 'PUT' });
      assert.equal(badId.data['error'], 'Invalid routine ID');
      const badDate = await call('/api/routines/1/checks/2026-02-30', { method: 'PUT' });
      assert.equal(badDate.data['error'], 'Date must be a real date in YYYY-MM-DD format');
      const badCadence = await call('/api/checklist?cadence=monthly');
      assert.equal(badCadence.status, 400);
      assert.equal(
        badCadence.data['error'],
        'Routine cadence must be daily, weekly, four-week, or twelve-week',
      );
    },
    { today },
  );
  assert.equal(queries.length, 0);
});
