/** A value the test relies on: fails with a clear message here instead of a TypeError further down. */
export function must<T>(value: T | undefined, what = 'value'): T {
  if (value === undefined) throw new Error(`Expected ${what} to be present`);
  return value;
}
