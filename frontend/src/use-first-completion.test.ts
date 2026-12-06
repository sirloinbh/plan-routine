import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';

import { useFirstCompletion } from './use-first-completion';

beforeEach(() => window.localStorage.clear());

test('the burst plays when an open day becomes complete, once, and not for a day shown complete', () => {
  const { result, rerender } = renderHook(
    ({ date, complete }) => useFirstCompletion(date, complete),
    { initialProps: { date: '2026-10-22', complete: true } },
  );
  // Opened already complete: no burst.
  expect(result.current.burst).toBe(false);
  rerender({ date: '2026-10-22', complete: false });
  rerender({ date: '2026-10-22', complete: true });
  expect(result.current.burst).toBe(true);
  act(() => result.current.end());
  expect(result.current.burst).toBe(false);
  // Unchecking and checking again the same day does not repeat it.
  rerender({ date: '2026-10-22', complete: false });
  rerender({ date: '2026-10-22', complete: true });
  expect(result.current.burst).toBe(false);
});

test('moving to another day does not count as finishing it', () => {
  const { result, rerender } = renderHook(
    ({ date, complete }) => useFirstCompletion(date, complete),
    { initialProps: { date: '2026-10-21', complete: false } },
  );
  rerender({ date: '2026-10-22', complete: true });
  expect(result.current.burst).toBe(false);
});
