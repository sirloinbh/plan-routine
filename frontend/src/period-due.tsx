import { useState } from 'react';

import { Checklist, type ChecklistItem } from './checklist';
import { isDone } from './checklist-progress';
import { RetryButton } from './components/load-state/load-state';
import { Notice } from './components/ui/notice';
import { formatDate } from './lib/format';
import { useChecklist } from './use-checklist';

// Unfinished routines of a longer period on the Today page, during the last 7 days of the period (#7). A week is
// never longer than that, so weekly routines are there every day (#542).
function PeriodDue({
  cadence,
  name,
  title,
}: {
  cadence: string;
  /** Names the routines: "Reload weekly routines". */
  name: string;
  title: string;
}) {
  const { data, loadFailed, notice, toggle, skip, unskip, saveAmount, retry } =
    useChecklist<ChecklistItem>(cadence);
  // Boxes checked here stay in place so a mistaken click can be undone, until the page is left.
  // Keyed by period, so a page left open does not keep showing them in the next period.
  const [checkedHere, setCheckedHere] = useState<Set<string>>(new Set());

  const keyOf = (item: ChecklistItem) => `${data?.period.start}/${item.id}`;
  const items = data?.endsSoon
    ? data.items.filter((item) => (!isDone(item) && !item.skipped) || checkedHere.has(keyOf(item)))
    : [];

  // Without a card, only a failure is worth showing: "check again" would have nothing to check.
  const shownNotice = items.length > 0 || notice?.kind === 'error' ? notice : undefined;

  if (!shownNotice && !loadFailed && items.length === 0) return null;

  return (
    <div className="flex flex-col items-start gap-2">
      <Notice notice={shownNotice} />
      {loadFailed && <RetryButton onRetry={retry}>Reload {name} routines</RetryButton>}
      {data && items.length > 0 && (
        <>
          <div className="w-full">
            <Checklist
              date={data.date}
              title={title}
              headingLevel="h2"
              items={items}
              onToggle={(item) => {
                setCheckedHere((current) => new Set(current).add(keyOf(item)));
                void toggle(data.date, item);
              }}
              onSkip={(item, reason) => {
                setCheckedHere((current) => new Set(current).add(keyOf(item)));
                return skip(data.date, item, reason);
              }}
              onUnskip={(item) => unskip(data.date, item)}
              onAmount={(item, amount) => void saveAmount(data.date, item, amount)}
            />
          </div>
          <p className="text-body-sm text-muted-foreground">
            Ends {formatDate(data.period.end)}.{' '}
            {data.remainingDays === 0
              ? 'Today is the last day'
              : `${data.remainingDays} ${data.remainingDays === 1 ? 'day' : 'days'} left`}
          </p>
        </>
      )}
    </div>
  );
}

export function WeeklyDue() {
  return <PeriodDue cadence="weekly" name="weekly" title="This week" />;
}

export function FourWeekDue() {
  return <PeriodDue cadence="four_week" name="4-week" title="4-week routines ending soon" />;
}

export function TwelveWeekDue() {
  return <PeriodDue cadence="twelve_week" name="12-week" title="12-week routines ending soon" />;
}
