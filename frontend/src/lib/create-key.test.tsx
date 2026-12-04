import { renderHook } from '@testing-library/react';
import { expect, test } from 'vitest';

import { useCreateKey } from './create-key';

test('the same body reuses its key, a changed body gets a new one, and done starts over', () => {
  const { result } = renderHook(() => useCreateKey());
  const first = result.current.headersFor({ name: 'Run' });
  expect(first['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/);
  expect(result.current.headersFor({ name: 'Run' })).toEqual(first);
  const changed = result.current.headersFor({ name: 'Run 5k' });
  expect(changed['Idempotency-Key']).not.toBe(first['Idempotency-Key']);
  result.current.done();
  expect(result.current.headersFor({ name: 'Run 5k' })['Idempotency-Key']).not.toBe(
    changed['Idempotency-Key'],
  );
});
