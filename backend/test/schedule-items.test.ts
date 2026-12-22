import assert from 'node:assert/strict';
import { test } from 'node:test';

import { expandRoutines, type RoutineRow, scheduleRange } from '../src/schedule-items.js';

const routine = (
  over: Partial<RoutineRow> & Pick<RoutineRow, 'id' | 'name' | 'cadence'>,
): RoutineRow => ({
  category: null,
  weekdays: null,
  timesPerWeek: null,
  ...over,
});

const none = { checked: new Set<string>(), skipped: new Set<string>() };

// 2026-12-20 is a Sunday: weeks run Sunday to Saturday.
test('schedule_items: daily routines on their weekdays, weekly ones once per week', () => {
  const items = expandRoutines(
    [
      routine({ id: 1, name: 'Run', cadence: 'daily', category: 'exercise', weekdays: [1, 3] }),
      routine({ id: 2, name: 'Clean the room', cadence: 'weekly', timesPerWeek: 2 }),
    ],
    { from: '2026-12-22', to: '2026-12-28' },
    '2026-11-01',
    { checked: new Set(['1:2026-12-23']), skipped: new Set(['2:2026-12-20']) },
  );
  assert.deepEqual(
    items.map((i) => [i.id, i.start, i.kind, i.title, i.status]),
    [
      ['routine-2:2026-12-20', '2026-12-22', 'routine', 'Clean the room (2× this week)', 'skipped'],
      ['routine-1:2026-12-23', '2026-12-23', 'workout', 'Run', 'done'],
      ['routine-2:2026-12-27', '2026-12-27', 'routine', 'Clean the room (2× this week)', 'planned'],
      ['routine-1:2026-12-28', '2026-12-28', 'workout', 'Run', 'planned'],
    ],
  );
  assert.ok(items.every((i) => i.fixed === false && i.minutes === null && i.path === '/routines'));
});

test('schedule_items: a 12-week routine is one item per period, dated in the range', () => {
  const items = expandRoutines(
    [routine({ id: 3, name: 'Quarter review', cadence: 'twelve_week' })],
    { from: '2026-12-22', to: '2027-01-31' },
    '2026-11-01',
    none,
  );
  assert.deepEqual(
    items.map((i) => [i.id, i.start, i.title]),
    [
      ['routine-3:2026-11-01', '2026-12-22', 'Quarter review (these 12 weeks)'],
      ['routine-3:2027-01-24', '2027-01-24', 'Quarter review (these 12 weeks)'],
    ],
  );
});

test('schedule_items: study and reading are study, and the list stops at 200', () => {
  const many = Array.from({ length: 10 }, (_, n) =>
    routine({
      id: n + 1,
      name: `Read ${n}`,
      cadence: 'daily',
      category: n % 2 ? 'reading' : 'study',
    }),
  );
  const items = expandRoutines(many, { from: '2026-12-01', to: '2027-01-31' }, '2026-11-01', none);
  assert.equal(items.length, 200);
  assert.ok(items.every((i) => i.kind === 'study'));
  assert.equal(items.at(-1)?.start, '2026-12-20');
});

test('schedule_items: the range is valid dates, in order, at most 62 days', () => {
  assert.equal(scheduleRange.safeParse({ from: '2026-12-01', to: '2027-01-31' }).success, true);
  assert.equal(scheduleRange.safeParse({ from: '2026-12-01', to: '2027-02-01' }).success, false);
  assert.equal(scheduleRange.safeParse({ from: '2026-12-10', to: '2026-12-09' }).success, false);
  assert.equal(scheduleRange.safeParse({ from: '2026-02-30', to: '2026-03-01' }).success, false);
});
