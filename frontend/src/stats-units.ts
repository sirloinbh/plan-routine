// The word a streak counts in (the components are in stats-trend.tsx).

/** The word a streak counts in: a routine's streak is in periods of its own cadence. */
export const streakUnit = (cadence: string) =>
  ({ daily: 'day', weekly: 'week', four_week: '4-week period', twelve_week: '12-week period' })[
    cadence
  ] ?? 'period';
export const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? '' : 's'}`;
