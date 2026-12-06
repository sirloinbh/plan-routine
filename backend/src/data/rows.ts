/** The one row a statement must return (an INSERT ... RETURNING, a single-row aggregate); a missing row is a bug, not a 404. */
export function onlyRow<T>(rows: readonly T[]): T {
  const row = rows[0];
  if (row === undefined) throw new Error('The statement returned no row');
  return row;
}
