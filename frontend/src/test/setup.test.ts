import { getConfig } from '@testing-library/react';
import { expect, test } from 'vitest';

// The app's setup must load the standard one; without it findBy* and waitFor give up after the 1 s default (#377).
test('the standard test setup is loaded: findBy* and waitFor wait 8 seconds', () => {
  expect(getConfig().asyncUtilTimeout).toBe(8_000);
});

test('the standard test setup is loaded: jsdom has the stand-ins screens need', () => {
  expect(typeof window.matchMedia).toBe('function');
  expect(typeof globalThis.ResizeObserver).toBe('function');
});
