import { expect, test } from 'vitest';

import { droppedRoutine } from './routine-order';

const list = (...ids: number[]) => ids.map((id) => ({ id }));

test('the routine that moved earlier or later is found with its new place', () => {
  expect(droppedRoutine(list(1, 2, 3, 4), list(1, 4, 2, 3))).toEqual({
    routine: { id: 4 },
    position: 1,
  });
  expect(droppedRoutine(list(1, 2, 3, 4), list(2, 3, 1, 4))).toEqual({
    routine: { id: 1 },
    position: 2,
  });
  expect(droppedRoutine(list(1, 2, 3), list(2, 1, 3))?.position).toBeGreaterThanOrEqual(0);
});

test('no change, or a different set of routines, is not a drop', () => {
  expect(droppedRoutine(list(1, 2, 3), list(1, 2, 3))).toBeNull();
  expect(droppedRoutine(list(1, 2, 3), list(1, 2))).toBeNull();
});
