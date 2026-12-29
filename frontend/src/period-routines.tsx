import { ArchivedRoutines } from './archived-routines';
import { Checklist, type ChecklistItem, ChecklistPending } from './checklist';
import { LoadingRegion, RetryButton } from './components/load-state/load-state';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { addDays } from './components/ui/date-fields';
import { EmptyState } from './components/ui/empty-state';
import { Label } from './components/ui/label';
import { NativeSelect } from './components/ui/native-select';
import { Notice } from './components/ui/notice';
import { useDateHeading } from './focus-moves';
import { weekdayDate } from './format-date';
import { formatDate } from './lib/format';
import { RoutineAddForm, RoutineItems, RoutineNotices } from './routine-list';
import { useChecklist } from './use-checklist';
import { useRoutineList } from './use-routine-list';

// The server's limit (backend/src/check-routes.ts): today and the seven days before it.
const editableDays = 7;

function periodDays({ start, end }: { start: string; end: string }) {
  const days: string[] = [];
  for (let day = start; day <= end; day = addDays(day, 1)) days.push(day);
  return days;
}

type PeriodPage = {
  cadence: string;
  /** Names the routines: "Manage weekly routines". */
  name: string;
  /** Names the current period: "This week". */
  periodName: string;
  /** Names the period before it: "Last week". */
  previousName: string;
  emptyHint: string;
  showRemaining?: boolean;
};

export function PeriodRoutines({
  cadence,
  name,
  periodName,
  previousName,
  emptyHint,
  showRemaining = false,
}: PeriodPage) {
  const list = useRoutineList(cadence);
  // Changing the routines below changes this period's checklist too.
  // A failed save usually means a routine changed elsewhere, so the list below reloads too.
  const checklist = useChecklist<ChecklistItem>(cadence, list.refresh);
  const { data } = checklist;
  const { heading, expectMove } = useDateHeading(data?.period.start);

  // #544 The server takes checks for today and the seven days before, so the period before this one can be opened while
  // its last day is one of them.
  const firstDay = data && addDays(data.today, -editableDays);
  const isCurrent = !data || data.today <= data.period.end;
  const shownName = isCurrent ? periodName : previousName;
  const previousEnd = data && addDays(data.period.start, -1);
  const canGoBack = !!previousEnd && !!firstDay && previousEnd >= firstDay;
  // An N-per-week routine is checked on single days, so the day can be chosen within the period shown.
  const days =
    data && firstDay && data.items.some((item) => item.timesPerWeek)
      ? periodDays(data.period).filter((day) => day >= firstDay && day <= data.today)
      : [];
  const go = (target: string | null) => {
    expectMove();
    checklist.moveTo(target);
  };

  return (
    <div className="flex flex-col gap-6">
      {data ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              ref={heading}
              tabIndex={-1}
              className="scroll-mt-[calc(env(safe-area-inset-top)+5rem)] text-body font-semibold"
            >
              {shownName} ({formatDate(data.period.start)} – {formatDate(data.period.end)})
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canGoBack}
                onClick={() => go(previousEnd ?? null)}
              >
                Previous period
              </Button>
              {!isCurrent && (
                <Button type="button" variant="ghost" size="sm" onClick={() => go(null)}>
                  Go to {periodName.toLowerCase()}
                </Button>
              )}
            </div>
          </div>
          {days.length > 1 && (
            <div className="flex items-center gap-2">
              <Label htmlFor={`${cadence}-day`} className="shrink-0">
                Day to check
              </Label>
              <NativeSelect
                id={`${cadence}-day`}
                value={data.date}
                onChange={(event) =>
                  checklist.moveTo(event.target.value === data.today ? null : event.target.value)
                }
              >
                {days.map((day) => (
                  <option key={day} value={day}>
                    {day === data.today ? `Today (${weekdayDate(day)})` : weekdayDate(day)}
                  </option>
                ))}
              </NativeSelect>
            </div>
          )}
          {showRemaining && isCurrent && (
            <p className="text-body-sm text-muted-foreground">
              {data.remainingDays === 0
                ? 'Today is the last day'
                : `${data.remainingDays} ${data.remainingDays === 1 ? 'day' : 'days'} left`}
            </p>
          )}
          <Notice notice={checklist.notice} />
          {checklist.loadFailed && (
            <RetryButton className="self-start" onRetry={checklist.retry}>
              Try again
            </RetryButton>
          )}
          {data.items.length === 0 ? (
            <EmptyState
              title={`No routines to check for ${shownName.toLowerCase()}`}
              description={emptyHint}
            />
          ) : (
            <Checklist
              date={data.date}
              title={shownName}
              weekName={shownName.toLowerCase()}
              items={data.items}
              onToggle={(item) => void checklist.toggle(data.date, item)}
              onSkip={(item, reason) => checklist.skip(data.date, item, reason)}
              onUnskip={(item) => checklist.unskip(data.date, item)}
              onAmount={(item, amount) => void checklist.saveAmount(data.date, item, amount)}
            />
          )}
        </div>
      ) : (
        <ChecklistPending
          failed={checklist.loadFailed}
          notice={checklist.notice}
          onRetry={checklist.retry}
        />
      )}
      <Card role="region" aria-label={`Manage ${name} routines`}>
        <CardHeader>
          <CardTitle asHeading="h2">Manage {name} routines</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <RoutineNotices notice={list.notice} />
          {list.loadFailed && (
            <RetryButton className="self-start" onRetry={list.refresh}>
              Reload the list
            </RetryButton>
          )}
          {list.routines === null ? (
            <LoadingRegion label="Loading routines" />
          ) : list.routines.length > 0 ? (
            <RoutineItems list={list} routines={list.routines} draftKey={cadence} />
          ) : (
            !list.loadFailed && (
              <p className="text-body-sm text-muted-foreground">No routines yet</p>
            )
          )}
          <RoutineAddForm
            list={list}
            draftKey={cadence}
            cadence={cadence}
            addLabel={`Add a ${name} routine`}
            addedTo={`the ${name} list`}
          />
          <ArchivedRoutines list={list} />
        </CardContent>
      </Card>
    </div>
  );
}

export function WeeklyRoutines() {
  return (
    <PeriodRoutines
      cadence="weekly"
      name="weekly"
      periodName="This week"
      previousName="Last week"
      emptyHint="Add something to do once a week below."
    />
  );
}

export function FourWeekRoutines() {
  return (
    <PeriodRoutines
      cadence="four_week"
      name="4-week"
      periodName="These 4 weeks"
      previousName="The previous 4 weeks"
      emptyHint="Add something to do once every 4 weeks below."
      showRemaining
    />
  );
}
