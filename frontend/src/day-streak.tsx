import { Streak } from './components/achievement/streak';
import { apiKey, useApiQuery } from './lib/query';

// #410 The streak of full days beside the Today checklist. It is the server's `dayStreak` of the stats page, read from
// an endpoint of its own because it loads after every check (#403). A check or a skip invalidates every key that starts
// with /api/stats (use-checklist.ts), so finishing the last routine updates the number without a reload. While it loads or if it fails, nothing is shown: the checklist is
// the page, the streak is a bonus.

type DayStreakData = { dayStreak: { current: number; best: number } };

export function TodayStreak() {
  const { data } = useApiQuery<DayStreakData>(
    apiKey('/api/stats', 'day-streak'),
    '/api/stats/day-streak',
    { staleTime: 0 },
  );
  if (!data?.dayStreak) return null;
  const { current, best } = data.dayStreak;
  return (
    <Streak
      count={current}
      best={best}
      note={current === 0 ? 'Check every routine today to start one.' : undefined}
    />
  );
}
