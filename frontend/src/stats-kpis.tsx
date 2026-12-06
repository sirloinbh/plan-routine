import { ResponsiveGrid } from './components/dashboard/grids';
import { KpiCard } from './components/kpi-card/kpi-card';
import type { TrendPoint } from './stats-trend';
import { streakUnit } from './stats-units';

// #412 Three numbers above the rates: this week's completion rate (with the change from last week and the last 8
// weeks as a line), the longest streak any active routine has reached, and how many routines are active.

type KpiItem = { name: string; cadence: string; archived: boolean; streak: { best: number } };

const rateOf = ({ checked, total }: TrendPoint) =>
  total === 0 ? null : Math.round((checked / total) * 100);

export function StatsKpis({ weeks, items }: { weeks: TrendPoint[]; items: KpiItem[] }) {
  const [thisWeek, lastWeek] = weeks;
  const now = thisWeek ? rateOf(thisWeek) : null;
  const before = lastWeek ? rateOf(lastWeek) : null;
  const diff = now !== null && before !== null ? now - before : null;
  // Oldest on the left; a week with no records has no rate and is left out of the line.
  const line = [...weeks]
    .reverse()
    .slice(-8)
    .flatMap((week) => rateOf(week) ?? []);

  const active = items.filter((item) => !item.archived);
  const best = active.reduce<KpiItem | null>(
    (top, item) => (top === null || item.streak.best > top.streak.best ? item : top),
    null,
  );
  const counts = active.reduce<Record<string, number>>((all, item) => {
    all[item.cadence] = (all[item.cadence] ?? 0) + 1;
    return all;
  }, {});
  const cadenceWord: Record<string, string> = {
    daily: 'daily',
    weekly: 'weekly',
    four_week: '4-week',
    twelve_week: '12-week',
  };
  return (
    <ResponsiveGrid columns={3} aria-label="Key numbers" role="group">
      <KpiCard
        label="Completion this week"
        value={now === null ? '–' : `${now}%`}
        foot={
          thisWeek && thisWeek.total > 0
            ? `${thisWeek.checked}/${thisWeek.total} done`
            : 'No records yet'
        }
        {...(diff === null
          ? {}
          : {
              change: {
                text: `${Math.abs(diff)} points vs last week`,
                direction: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
                tone: diff > 0 ? 'good' : diff < 0 ? 'bad' : 'neutral',
              } as const,
            })}
        trend={line}
        trendLabel={`Last ${line.length} weeks`}
      />
      <KpiCard
        label="Best streak"
        value={best ? String(best.streak.best) : '–'}
        {...(best
          ? {
              unit: streakUnit(best.cadence) + (best.streak.best === 1 ? '' : 's'),
              foot: best.name,
            }
          : {})}
      />
      <KpiCard
        label="Routines active"
        value={String(active.length)}
        foot={
          Object.entries(counts)
            .map(([cadence, count]) => `${count} ${cadenceWord[cadence] ?? cadence}`)
            .join(' · ') || 'None yet'
        }
      />
    </ResponsiveGrid>
  );
}
