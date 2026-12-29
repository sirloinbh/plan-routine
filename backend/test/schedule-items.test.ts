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

const none = { checks: [], skipped: new Set<string>() };
const checksOn = (routineId: number, ...dates: string[]) =>
  dates.map((periodStart) => ({ routineId, periodStart }));

// 2026-12-20 is a Sunday: weeks run Sunday to Saturday.
test('schedule_items: daily routines on their weekdays, weekly ones once per week', () => {
  const items = expandRoutines(
    [
      routine({ id: 1, name: 'Run', cadence: 'daily', category: 'exercise', weekdays: [1, 3] }),
      routine({ id: 2, name: 'Clean the room', cadence: 'weekly', timesPerWeek: 2 }),
    ],
    { from: '2026-12-22', to: '2026-12-28' },
    '2026-11-01',
    { checks: checksOn(1, '2026-12-23'), skipped: new Set(['2:2026-12-20']) },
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

test('schedule_items: a times-per-week routine is done once its week holds enough checks (#530)', () => {
  const statusWith = (...dates: string[]) =>
    expandRoutines(
      [routine({ id: 4, name: 'Swim', cadence: 'weekly', timesPerWeek: 3 })],
      { from: '2026-12-22', to: '2026-12-26' },
      '2026-11-01',
      { checks: checksOn(4, ...dates), skipped: new Set() },
    ).map((i) => i.status);
  // Monday, Wednesday and Friday, none of them the week's Sunday.
  assert.deepEqual(statusWith('2026-12-21', '2026-12-23', '2026-12-25'), ['done']);
  assert.deepEqual(statusWith('2026-12-20'), ['planned']);
  assert.deepEqual(statusWith('2026-12-21', '2026-12-23'), ['planned']);
  // Checks of the weeks before and after do not count.
  assert.deepEqual(statusWith('2026-12-19', '2026-12-21', '2026-12-27'), ['planned']);
});

test('schedule_items: a once-a-week routine is done by the one check at its week start', () => {
  const items = expandRoutines(
    [routine({ id: 5, name: 'Laundry', cadence: 'weekly' })],
    { from: '2026-12-22', to: '2026-12-28' },
    '2026-11-01',
    { checks: checksOn(5, '2026-12-20'), skipped: new Set() },
  );
  assert.deepEqual(
    items.map((i) => i.status),
    ['done', 'planned'],
  );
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
