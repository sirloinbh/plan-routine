import { Checklist, type ChecklistItem, ChecklistPending } from './checklist';
import { progressText } from './checklist-progress';
import { CompletionStamp } from './components/achievement/completion-stamp';
import { Confetti } from './components/success/confetti';
import { Button } from './components/ui/button';
import { EmptyState } from './components/ui/empty-state';
import { Notice } from './components/ui/notice';
import { TodayStreak } from './day-streak';
import { useDateHeading } from './focus-moves';
import { dateHeading } from './format-date';
import { groupByCategory } from './routine-groups';
import type { Routine } from './routines';
import { useChecklist } from './use-checklist';
import { useFirstCompletion } from './use-first-completion';

type DailyItem = Routine & ChecklistItem;

export function DailyChecklist() {
  const { data, loadFailed, notice, toggle, skip, unskip, saveAmount, moveTo, retry } =
    useChecklist<DailyItem>('daily');
  const { heading, expectMove } = useDateHeading(data?.date);

  // #410 Every routine of the day is checked or skipped, and at least one is checked.
  const allDone =
    !!data &&
    data.items.length > 0 &&
    data.items.every((item) => item.checked || item.skipped) &&
    data.items.some((item) => item.checked);
  const { burst, end } = useFirstCompletion(data?.date, allDone);

  const go = (target: string | null) => {
    expectMove();
    moveTo(target);
  };

  if (!data)
    return <ChecklistPending failed={loadFailed} notice={notice} onRetry={retry} shape="cards" />;

  const groups = groupByCategory(data.items).filter((group) => group.routines.length > 0);
  const isToday = data.date === data.today;

  return (
    <div className="flex flex-col gap-4">
      <div className="relative flex flex-wrap items-center justify-between gap-3">
        <Confetti active={burst} onDone={end} />
        <div className="flex flex-col gap-2">
          <h2
            ref={heading}
            tabIndex={-1}
            className="scroll-mt-[calc(env(safe-area-inset-top)+5rem)] text-body font-semibold"
          >
            {dateHeading(data.date, data.today)}
          </h2>
          <p className="text-body-sm text-muted-foreground">
            {progressText(data.items)} done overall
          </p>
          <TodayStreak />
          {allDone ? <CompletionStamp className="self-start" label="All done" /> : null}
          <p role="status" className="sr-only">
            {allDone ? 'All routines for this day are done.' : ''}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data.previousDate}
            onClick={() => data.previousDate && go(data.previousDate)}
          >
            Previous day
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!data.nextDate}
            onClick={() => data.nextDate && go(data.nextDate === data.today ? null : data.nextDate)}
          >
            Next day
          </Button>
          {!isToday && (
            <Button type="button" variant="ghost" size="sm" onClick={() => go(null)}>
              Go to today
            </Button>
          )}
        </div>
      </div>
      <Notice notice={notice} />
      {groups.length === 0 ? (
        <EmptyState
          title="No routines to check"
          description="Add your daily tasks in the Daily routines menu first."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.map((group) => (
            <Checklist
              key={group.key}
              date={data.date}
              title={group.label}
              items={group.routines}
              onToggle={(item) => void toggle(data.date, item)}
              onSkip={(item, reason) => skip(data.date, item, reason)}
              onUnskip={(item) => unskip(data.date, item)}
              onAmount={(item, amount) => void saveAmount(data.date, item, amount)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
