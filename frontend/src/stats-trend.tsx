import { LineChart } from './components/chart/chart';
import { Card, CardContent } from './components/ui/card';
import { formatDate } from './lib/format';

export type TrendPoint = { start: string; end: string; checked: number; total: number };
export type Streak = { current: number; best: number };

const rate = ({ checked, total }: TrendPoint) =>
  total === 0 ? null : Math.round((checked / total) * 100);

// #464 The kit LineChart (design-system 1.3.0): a fixed 0 to 100% axis, a gap (not a false 0%) for a period with no
// records, and the same values in a table that a screen reader reads and the details under the chart show.
function TrendChart({ title, points }: { title: string; points: TrendPoint[] }) {
  // Oldest on the left, so the line reads forward in time.
  const ordered = [...points].reverse();
  const known = ordered.some((point) => point.total > 0);
  return (
    <Card role="region" aria-label={`${title} trend`}>
      <CardContent className="flex flex-col gap-2 pt-6">
        {known ? (
          <LineChart
            title={title}
            valueLabel="Done"
            min={0}
            max={100}
            format={(value) => `${value}%`}
            showTable
            data={ordered.map((point) => ({
              label: formatDate(point.start, 'short'),
              value: rate(point),
              note: point.total > 0 ? `${point.checked}/${point.total}` : undefined,
            }))}
          />
        ) : (
          <>
            <p className="text-body-sm font-medium">{title}</p>
            <p className="text-body-sm text-muted-foreground">No records yet</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function TrendCards({ weeks, fourWeeks }: { weeks: TrendPoint[]; fourWeeks: TrendPoint[] }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <TrendChart title="Weekly trend (12 weeks)" points={weeks} />
      <TrendChart title="4-week trend (6 periods)" points={fourWeeks} />
    </div>
  );
}

// Streaks count periods of the routine's own cadence; the unit makes that plain.
export function StreakText({ streak, cadence }: { streak: Streak; cadence: string }) {
  const unit =
    { daily: 'day', weekly: 'week', four_week: '4-week period', twelve_week: '12-week period' }[
      cadence
    ] ?? 'period';
  const plural = (count: number) => `${count} ${unit}${count === 1 ? '' : 's'}`;
  return (
    <span className="text-caption text-muted-foreground">
      Streak {plural(streak.current)} · best {plural(streak.best)}
    </span>
  );
}
