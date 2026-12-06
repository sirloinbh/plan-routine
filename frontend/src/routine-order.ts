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
