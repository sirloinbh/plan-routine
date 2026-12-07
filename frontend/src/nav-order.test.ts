import { expect, test } from 'vitest';

import { navOrder, tabItems } from './nav-order';

const item = (to: string) => ({ to, label: to });

test('every page appears once, in group order, then the pages with no group', () => {
  const groups = [
    { heading: 'Do', items: [item('/today'), item('/diary')] },
    { heading: 'Review', items: [item('/records')] },
  ];
  expect(navOrder(groups, [item('/settings')]).map((page) => page.to)).toEqual([
    '/today',
    '/diary',
    '/records',
    '/settings',
  ]);
});

test('each grouped page carries its heading, and the pages with no group carry none (#409)', () => {
  const groups = [{ heading: 'Do', items: [item('/today')] }];
  expect(navOrder(groups, [item('/settings')]).map((page) => page.group)).toEqual([
    'Do',
    undefined,
  ]);
});

test('the four tabs come first and the rest keep their order', () => {
  const all = ['/diary', '/records', '/today', '/plans', '/twelve-week', '/weekly'].map(item);
  expect(tabItems(all).map((page) => page.to)).toEqual([
    '/today',
    '/weekly',
    '/twelve-week',
    '/records',
    '/diary',
    '/plans',
  ]);
});
