// #413 Which routine a drop moved, and where it went, from the order before and after. A reorder moves one item, so
// the others keep their relative order: the moved one is the item at the first difference or the one that was there.

export function droppedRoutine<T extends { id: number }>(before: T[], after: T[]) {
  const first = after.findIndex((item, place) => before[place]?.id !== item.id);
  if (first < 0 || before.length !== after.length) return null;
  const without = (list: T[], id: number) =>
    list.filter((item) => item.id !== id).map((item) => item.id);
  for (const candidate of [after[first], before[first]]) {
    if (!candidate) continue;
    const same = without(before, candidate.id).join() === without(after, candidate.id).join();
    if (same)
      return { routine: candidate, position: after.findIndex((item) => item.id === candidate.id) };
  }
  return null;
}

export const sameOrder = (a: { id: number }[], b: { id: number }[]) =>
  a.length === b.length && a.every((item, place) => item.id === b[place]?.id);

/**
 * The list with one group in the order of `ids`: the group's items trade places among themselves and are numbered 0..n,
 * as the server numbers them after a move. Other items, and ids no longer in the list, change nothing (#549).
 */
export function withGroupOrder<T extends { id: number; sortOrder: number }>(
  list: T[],
  ids: number[],
) {
  const byId = new Map(list.map((item) => [item.id, item]));
  const ordered = ids.flatMap((id) => byId.get(id) ?? []);
  const members = new Set(ordered.map((item) => item.id));
  let place = 0;
  return list.map((item) => {
    if (!members.has(item.id)) return item;
    const moved = { ...(ordered[place] ?? item), sortOrder: place };
    place += 1;
    return moved;
  });
}
