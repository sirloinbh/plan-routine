import {
  type MouseEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useLocation } from 'react-router';

import { LoadingRegion, RetryButton } from './components/load-state/load-state';
import { bandLevel } from './components/month-calendar/heatmap-bands';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { EmptyState } from './components/ui/empty-state';
import { MonthField } from './components/ui/month-field';
import { Notice } from './components/ui/notice';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from './components/ui/sheet';
import { dateHeading, weekdayDate } from './format-date';
import { formatDate, serviceToday } from './lib/format';
import { apiKey, useApiQuery } from './lib/query';
import { errorText } from './lib/use-notice';
import { useReturnFocus } from './lib/use-return-focus';
import { cn } from './lib/utils';
import { groupByCategory } from './routine-groups';
import type { Routine } from './routines';
import { useReloadWhenCurrent } from './use-date-change';

type DaySummary = { date: string; checked: number; total: number; hasDiary: boolean };
type MonthData = {
  today: string;
  month: string;
  previousMonth: string | null;
  nextMonth: string | null;
  days: DaySummary[];
};
type DayRoutine = Routine & {
  checked: boolean;
  archived: boolean;
  skipped?: boolean;
  skipReason?: string | null;
  unit?: string | null;
  amount?: number | null;
};
type DayData = {
  date: string;
  today: string;
  progress: { checked: number; total: number };
  routines: DayRoutine[];
  diary: {
    body: string;
    goodNote: string | null;
    regretNote: string | null;
    tomorrowNote: string | null;
  } | null;
};

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const monthLabel = (month: string) => {
  const [year, number] = month.split('-');
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(Number(year), Number(number) - 1, 1)));
};

// Calendar dates, so the weekday does not depend on the device's time zone.
const weekdayIndex = (date: string) => new Date(`${date}T00:00:00Z`).getUTCDay();

// #411 The month as a heatmap: the more of the day's routines were done, the darker the day. The kit heatmap's bands
// give the level (0 to 4) of a completion rate; the day keeps its own button, so its name can still say "2/4 done".
// Bands: 1%, 34%, 67% and 100%. Each shade sets the text colour that reads at 4.5:1 or more on it, in light and dark,
// and the "checked/total" text inherits it (#547). At 60% neither text colour did.
const rateBands = [1, 34, 67, 100];
const shades = [
  'bg-accent',
  'bg-primary/20',
  'bg-primary/40',
  'bg-primary/70 text-primary-foreground',
  'bg-primary text-primary-foreground',
] as const;
const legend = ['0%', '1–33%', '34–66%', '67–99%', '100%'];
const levelOf = ({ checked, total }: DaySummary) =>
  bandLevel(total > 0 ? Math.floor((checked / total) * 100) : undefined, rateBands);

const dayLabel = ({ date, checked, total, hasDiary }: DaySummary) =>
  `${weekdayDate(date)}: daily routines ${checked}/${total} done, diary ${hasDiary ? 'written' : 'not written'}`;

function Calendar({
  data,
  selected,
  onSelect,
}: {
  data: MonthData;
  selected: string | null;
  onSelect: (date: string, event: MouseEvent<HTMLElement>) => void;
}) {
  const firstWeekday = weekdayIndex(`${data.month}-01`);
  return (
    <div className="flex flex-col gap-1">
      <div
        className="grid grid-cols-7 gap-1 text-center text-caption text-muted-foreground"
        aria-hidden
      >
        {weekdays.map((weekday) => (
          <span key={weekday}>{weekday}</span>
        ))}
      </div>
      <ol className="grid grid-cols-7 gap-1">
        {data.days.map((day, index) => (
          <li
            key={day.date}
            style={index === 0 ? { gridColumnStart: firstWeekday + 1 } : undefined}
          >
            <button
              type="button"
              aria-label={dayLabel(day)}
              aria-pressed={day.date === selected}
              aria-current={day.date === data.today ? 'date' : undefined}
              className={cn(
                'flex min-h-12 w-full flex-col items-center justify-center gap-1 rounded-md border border-transparent px-1 py-1 text-body-sm transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                // A shaded day keeps its shade on hover, so its text stays readable.
                day.total > 0 ? shades[levelOf(day)] : 'hover:bg-accent',
                day.date === selected ? 'border-foreground' : 'hover:border-muted-foreground',
                day.date === data.today && 'font-semibold',
              )}
              onClick={(event) => onSelect(day.date, event)}
            >
              <span>{Number(day.date.slice(8))}</span>
              {/* text-caption has a muted colour of its own; the count takes the colour of its shade. */}
              <span className="text-caption text-inherit">
                {/* A no-break space keeps the row's height, so the dates stay level. */}
                {day.total > 0 ? `${day.checked}/${day.total}` : '\u00a0'}
              </span>
              <span
                aria-hidden
                className={cn(
                  'size-1.5 rounded-full',
                  day.hasDiary ? 'bg-foreground ring-1 ring-background' : 'bg-transparent',
                )}
              />
            </button>
          </li>
        ))}
      </ol>
      <ul
        aria-label="Shades by share of routines done"
        className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted-foreground"
      >
        {legend.map((text, level) => (
          <li key={text} className="flex items-center gap-1">
            <span aria-hidden className={cn('size-3.5 rounded-sm border', shades[level])} />
            {text}
          </li>
        ))}
      </ul>
      <p className="text-caption text-muted-foreground">A dot marks a day with a diary entry</p>
    </div>
  );
}

function DayDetail({ day }: { day: DayData }) {
  const groups = groupByCategory(day.routines).filter((group) => group.routines.length > 0);
  const notes = day.diary
    ? [
        { label: 'What went well', text: day.diary.goodNote },
        { label: 'What could be better', text: day.diary.regretNote },
        { label: 'To do tomorrow', text: day.diary.tomorrowNote },
      ].filter((note) => note.text)
    : [];

  return (
    <div
      className="flex flex-col gap-4"
      role="region"
      aria-label={`Records for ${formatDate(day.date)}`}
    >
      <div>
        <h2 className="text-body font-semibold">{dateHeading(day.date, day.today)}</h2>
        {day.progress.total > 0 && (
          <p className="text-body-sm text-muted-foreground">
            Daily routines {day.progress.checked}/{day.progress.total} done
          </p>
        )}
      </div>
      {groups.length === 0 && !day.diary ? (
        <EmptyState
          title="No records for this day"
          description="There are no routines or diary entries."
          headingLevel="h3"
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {groups.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Daily routines</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                {groups.map((group) => (
                  <div key={group.key} className="flex flex-col gap-1">
                    <h4 className="text-body-sm font-semibold">{group.label}</h4>
                    <ul className="flex flex-col gap-1">
                      {group.routines.map((routine) => (
                        <li
                          key={routine.id}
                          className="flex flex-wrap items-center gap-2 text-body-sm"
                        >
                          <span aria-hidden className="shrink-0">
                            {routine.checked ? '✓' : routine.skipped ? '–' : '·'}
                          </span>
                          <span className="min-w-0 flex-1 basis-40 wrap-anywhere">
                            {routine.name}
                          </span>
                          <span className="text-caption text-muted-foreground">
                            {routine.checked ? 'Done' : routine.skipped ? 'Skipped' : 'Not done'}
                            {routine.checked && routine.unit && routine.amount != null
                              ? ` · ${routine.amount} ${routine.unit}`
                              : ''}
                          </span>
                          {routine.archived && <Badge variant="secondary">Archived</Badge>}
                          {routine.skipped && routine.skipReason && (
                            <span className="basis-full pl-5 text-caption wrap-anywhere text-muted-foreground">
                              Reason: {routine.skipReason}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
          <Card>
            <CardHeader>
              <CardTitle>Diary</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {day.diary ? (
                <>
                  <p className="text-body-sm wrap-anywhere whitespace-pre-wrap">{day.diary.body}</p>
                  {notes.map((note) => (
                    <div key={note.label} className="flex flex-col gap-1">
                      <h4 className="text-body-sm font-semibold">{note.label}</h4>
                      <p className="text-body-sm wrap-anywhere whitespace-pre-wrap">{note.text}</p>
                    </div>
                  ))}
                </>
              ) : (
                <p className="text-body-sm text-muted-foreground">No diary entry for this day</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

// The day in ?date=YYYY-MM-DD, if it is a real date that can have records (2000-01-01 to today by this device's clock).
function dateFromAddress(search: string) {
  const date = new URLSearchParams(search).get('date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  // An impossible day such as 02-30 rolls over, so it no longer reads back as the same date.
  const parsed = new Date(`${date}T00:00:00Z`);
  const real = !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
  return real && date >= '2000-01-01' && date <= serviceToday() ? date : null;
}

const WIDE = '(min-width: 768px)';
const subscribeWide = (onChange: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};
/** True from md (768px) up: the day sits under the calendar. A phone gets false and opens it in a bottom sheet. */
const useWide = () =>
  useSyncExternalStore(
    subscribeWide,
    () => window.matchMedia(WIDE).matches,
    () => false,
  );

// The sheet takes a history entry while it is open, so the back gesture closes the sheet instead of leaving the page.
function useSheetHistory(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    window.history.pushState({ ...(window.history.state as object | null), daySheet: true }, '');
    const onPop = () => close();
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      // Closed by the button or a choice, not by going back: remove the entry it added.
      if ((window.history.state as { daySheet?: boolean } | null)?.daySheet) window.history.back();
    };
  }, [open, close]);
}

// Read-only on purpose: checks and the diary change on their own pages, under their own rules.
export function Records() {
  const { search, key } = useLocation();
  const linked = dateFromAddress(search);
  // Every visit to a named day starts there, also from a search on this page and for the same day again (#541).
  return <RecordsFrom key={linked ? key : 'today'} linked={linked} />;
}

/** `linked` is the day named by ?date=: its month opens with that day chosen. */
function RecordsFrom({ linked }: { linked: string | null }) {
  // null follows the server's current month.
  const [month, setMonth] = useState<string | null>(linked?.slice(0, 7) ?? null);
  // null follows the server's today, until a day is picked.
  const [chosen, setChosen] = useState<string | null>(linked);

  // Each month and each day is its own query, so loading one never refetches the other.
  const monthQuery = useApiQuery<MonthData>(
    apiKey('/api/records', month),
    `/api/records${month ? `?month=${month}` : ''}`,
    { staleTime: 0 },
  );
  // The calendar stays on screen while the next month loads or fails to load.
  const lastMonth = useRef<MonthData | null>(null);
  if (monthQuery.data) lastMonth.current = monthQuery.data;
  const data = monthQuery.data ?? lastMonth.current;
  const monthFailed = monthQuery.isError;
  const monthNotice = monthQuery.error
    ? { kind: 'error' as const, text: errorText(monthQuery.error) }
    : undefined;

  // Today stands in only while its month is on screen; a day from another month is never shown.
  const shownMonth = month ?? data?.month;
  const selected =
    chosen ?? (data && shownMonth && data.today.startsWith(`${shownMonth}-`) ? data.today : null);

  const dayQuery = useApiQuery<DayData>(
    apiKey('/api/records', 'day', selected),
    `/api/records/${selected}`,
    { enabled: selected !== null, staleTime: 0 },
  );
  const day = dayQuery.data ?? null;
  const dayFailed = selected !== null && dayQuery.isError;
  const dayNotice = dayFailed
    ? { kind: 'error' as const, text: errorText(dayQuery.error) }
    : undefined;

  const { refetch: refetchMonth } = monthQuery;
  const { refetch: refetchDay } = dayQuery;
  const reloadMonth = useCallback(() => void refetchMonth(), [refetchMonth]);
  const reloadDay = useCallback(() => void refetchDay(), [refetchDay]);
  // The month and the chosen day both load again when the date changes or the page is shown again.
  const refetchBoth = useCallback(async () => {
    await Promise.all([refetchMonth(), selected === null ? null : refetchDay()]);
  }, [refetchMonth, refetchDay, selected]);
  useReloadWhenCurrent({ refetch: refetchBoth }, '/api/records');

  const wide = useWide();
  // On a phone the chosen day opens in a bottom sheet, also when the address names it.
  const [sheetOpen, setSheetOpen] = useState(linked !== null);
  const closeSheet = useCallback(() => setSheetOpen(false), []);
  useSheetHistory(sheetOpen && !wide, closeSheet);

  // The day's button gets the focus back when the sheet closes; a day opened by the address has none, so the month
  // heading takes it (#550).
  const heading = useRef<HTMLHeadingElement>(null);
  const { remember, onCloseAutoFocus } = useReturnFocus(heading);

  const selectDay = (date: string, event: MouseEvent<HTMLElement>) => {
    remember(event);
    setChosen(date);
    setSheetOpen(true);
    // The same day changes nothing the load depends on, so ask for it again.
    if (date === selected) reloadDay();
  };

  // No day is chosen in the new month yet; the month's own load follows from the change.
  const moveMonth = (target: string) => {
    setMonth(target);
    setChosen(null);
  };

  if (!data)
    return monthFailed ? (
      <div className="flex flex-col items-start gap-3">
        <Notice notice={monthNotice} />
        <RetryButton onRetry={reloadMonth}>Try again</RetryButton>
      </div>
    ) : (
      <LoadingRegion label="Loading records" shape="card" />
    );

  const detail: ReactNode = (
    <>
      <Notice notice={dayNotice} />
      {dayFailed && (
        <RetryButton className="self-start" onRetry={reloadDay}>
          Reload this day's records
        </RetryButton>
      )}
      {!selected ? (
        <p className="text-body-sm text-muted-foreground">Choose a day to see its records</p>
      ) : day?.date === selected ? (
        <DayDetail day={day} />
      ) : (
        !dayFailed && <LoadingRegion label="Loading this day's records" shape="cards" />
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <Card role="region" aria-label={`${monthLabel(data.month)} calendar`}>
        <CardHeader className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle asHeading="h2" ref={heading} tabIndex={-1} className="outline-none">
            {monthLabel(data.month)}
          </CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <MonthField
              label="Go to month"
              value={data.month}
              min="2000-01"
              max={data.today.slice(0, 7)}
              onValueChange={(value) => {
                // Typing passes through partial months; only a whole month inside the range moves the calendar.
                if (
                  /^\d{4}-\d{2}$/.test(value) &&
                  value >= '2000-01' &&
                  value <= data.today.slice(0, 7)
                ) {
                  if (value !== data.month) moveMonth(value);
                }
              }}
              className="w-40"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!data.previousMonth}
              onClick={() => data.previousMonth && moveMonth(data.previousMonth)}
            >
              Previous month
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!data.nextMonth}
              onClick={() => data.nextMonth && moveMonth(data.nextMonth)}
            >
              Next month
            </Button>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <Notice notice={monthNotice} />
          {monthFailed && (
            <RetryButton className="self-start" onRetry={reloadMonth}>
              Try again
            </RetryButton>
          )}
          <Calendar data={data} selected={selected} onSelect={selectDay} />
        </CardContent>
      </Card>
      {wide ? (
        detail
      ) : (
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent
            side="bottom"
            className="max-h-[90dvh] overflow-y-auto"
            onCloseAutoFocus={onCloseAutoFocus}
          >
            <SheetHeader>
              <SheetTitle>{selected ? dateHeading(selected, data.today) : 'Day'}</SheetTitle>
              <SheetDescription className="sr-only">Records of the chosen day</SheetDescription>
            </SheetHeader>
            <div className="px-4 pb-6">{detail}</div>
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
