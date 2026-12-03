import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatTodaySummary } from '../src/today-summary.js';

test('today_summary: nothing recorded', () => {
  const s = formatTodaySummary('2026-12-03', { total: 0, checked: 0 });
  assert.deepEqual(s, {
    date: '2026-12-03',
    headline: 'No daily routines',
    items: [],
    empty: true,
    path: '/',
  });
});

test('today_summary: three of four checked', () => {
  const s = formatTodaySummary('2026-12-03', { total: 4, checked: 3 });
  assert.equal(s.headline, '3 of 4 daily routines checked');
  assert.deepEqual(s.items, [{ label: 'Done', value: '75%' }]);
  assert.equal(s.empty, false);
});
