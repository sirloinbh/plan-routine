import { useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';

import { LoadingRegion, RetryButton } from './components/load-state/load-state';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { addDays } from './components/ui/date-fields';
import { Notice } from './components/ui/notice';
import { LabeledTextarea } from './labeled-textarea';
import { LeaveDialog } from './leave-dialog';
import { useLeaveGuard } from './leave-guard';
import { formatDate } from './lib/format';
import { NextIcon, PreviousIcon } from './lib/icons';
import { apiKey, useApiMutation, useApiQuery } from './lib/query';
import { errorText, useNotice } from './lib/use-notice';
import { useReloadWhenCurrent } from './use-date-change';

// The server enforces the same limit (backend/src/weekly-review-routes.ts).
const noteLimit = 1000;
const path = '/api/weekly-review';

type Notes = { wentWell: string | null; toChange: string | null };
type ReviewData = {
  today: string;
  week: { start: string; end: string };
  previousWeek: string | null;
  nextWeek: string | null;
  rate: { checked: number; total: number };
  mostMissed: { id: number; name: string; cadence: string; missed: number; total: number }[];
  notes: Notes;
};

// Rounding must not claim all or nothing while neither is true (same rule as the stats page).
const percent = ({ checked, total }: { checked: number; total: number }) => {
  const value = Math.round((checked / total) * 100);
  if (checked > 0 && value === 0) return 1;
  if (checked < total && value === 100) return 99;
  return value;
};

// Only the notes typed in and not saved yet, per week.
type Draft = { wentWell?: string; toChange?: string };
type Drafts = Record<string, Draft>;

// The page keeps `draft` while another week is shown. A note without a draft always shows the loaded text, so a fresh
// answer reaches an untouched form and a save cannot put an old cached note back (#533).
function NotesForm({
  data,
  draft,
  onDraft,
}: {
  data: ReviewData;
  draft: Draft | undefined;
  onDraft: (week: string, notes: Draft | null) => void;
}) {
  const queryClient = useQueryClient();
  const wentWell = draft?.wentWell ?? data.notes.wentWell ?? '';
  const toChange = draft?.toChange ?? data.notes.toChange ?? '';
  const edit = (field: keyof Draft, value: string) => {
    const { [field]: _old, ...rest } = draft ?? {};
    // Typed back to the saved text: nothing is unsaved in this note any more.
    const next = value === (data.notes[field] ?? '') ? rest : { ...rest, [field]: value };
    onDraft(data.week.start, Object.keys(next).length > 0 ? next : null);
  };
  const { notice, status, error, clear } = useNotice();
  const save = useApiMutation<{ notes: Notes }, Notes>(
    (body) => ({ path: `${path}/${data.week.start}`, method: 'PUT', body }),
    {
      invalidate: [apiKey(path)],
      // The reload after the save can fail; the cache still gets the saved notes, since the draft is dropped.
      onSuccess: ({ notes }) =>
        queryClient.setQueriesData<ReviewData>({ queryKey: apiKey(path) }, (cached) =>
          cached?.week.start === data.week.start ? { ...cached, notes } : cached,
        ),
    },
  );
  const tooLong = wentWell.trim().length > noteLimit || toChange.trim().length > noteLimit;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (tooLong) return;
    clear();
    save.mutate(
      { wentWell, toChange },
      {
        onSuccess: () => {
          onDraft(data.week.start, null);
          status('Saved the notes');
        },
        onError: (cause) => error(cause),
      },
    );
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} aria-label="Weekly review notes">
      <LabeledTextarea
        id="review-went-well"
        label="What went well"
        value={wentWell}
        rows={4}
        limit={noteLimit}
        readOnly={save.isPending}
        invalid={wentWell.trim().length > noteLimit}
        onChange={(value) => edit('wentWell', value)}
      />
      <LabeledTextarea
        id="review-to-change"
        label="What to change next week"
        value={toChange}
        rows={4}
        limit={noteLimit}
        readOnly={save.isPending}
        invalid={toChange.trim().length > noteLimit}
        onChange={(value) => edit('toChange', value)}
      />
      <Notice notice={notice} className="wrap-anywhere" />
      <Button type="submit" className="self-start" disabled={save.isPending || tooLong}>
        {save.isPending ? 'Saving…' : 'Save notes'}
      </Button>
    </form>
  );
}

export function WeeklyReview() {
  // null is this week, never its date, so each week has one place in the cache (#533). Moving back and forth asks the
  // server for the neighbour it named.
  const [week, setWeek] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Drafts>({});
  const keepDraft = (start: string, notes: Draft | null) =>
    setDrafts(({ [start]: _old, ...rest }) => (notes ? { ...rest, [start]: notes } : rest));
  // The drafts of the weeks not on screen would be lost too.
  const guard = useLeaveGuard(Object.keys(drafts).length > 0);
  const query = useApiQuery<ReviewData>(
    apiKey(path, week ?? 'current'),
    week ? `${path}?week=${week}` : path,
    { staleTime: 0 },
  );
  useReloadWhenCurrent(query, path);
  const data = query.data ?? null;

  if (!data)
    return query.isError ? (
      <div className="flex flex-col items-start gap-3">
        <Notice notice={{ kind: 'error', text: errorText(query.error) }} />
        <RetryButton className="self-start" onRetry={() => void query.refetch()}>
          Try again
        </RetryButton>
      </div>
    ) : (
      <LoadingRegion label="Loading the weekly review" shape="cards" />
    );

  const range = `${formatDate(data.week.start)} – ${formatDate(data.week.end)}`;
  // Weeks after this one are never offered, so the next week is this week once it has started within the last 7 days.
  const nextIsThisWeek = data.nextWeek !== null && data.today < addDays(data.nextWeek, 7);
  return (
    <div className="flex flex-col gap-6">
      {query.isError && <Notice notice={{ kind: 'error', text: errorText(query.error) }} />}
      <nav aria-label="Choose a week" className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          disabled={!data.previousWeek}
          onClick={() => setWeek(data.previousWeek)}
        >
          <PreviousIcon aria-hidden /> Previous week
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={!data.nextWeek}
          onClick={() => setWeek(nextIsThisWeek ? null : data.nextWeek)}
        >
          Next week <NextIcon aria-hidden />
        </Button>
        <h2 className="min-w-0 text-body font-semibold wrap-anywhere" aria-live="polite">
          {range}
        </h2>
      </nav>
      <div className="grid gap-4 md:grid-cols-2">
        <Card role="region" aria-label="Completion rate of the week">
          <CardHeader>
            <CardTitle>Completion rate</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-1">
            {data.rate.total === 0 ? (
              <p className="text-body-sm text-muted-foreground">No records this week</p>
            ) : (
              <>
                <p className="text-stat tabular-nums">{percent(data.rate)}%</p>
                <p className="text-body-sm text-muted-foreground">
                  {data.rate.checked} of {data.rate.total} daily and weekly routine checks
                </p>
              </>
            )}
          </CardContent>
        </Card>
        <Card role="region" aria-label="Most missed routines">
          <CardHeader>
            <CardTitle>Most missed</CardTitle>
          </CardHeader>
          <CardContent>
            {data.mostMissed.length === 0 ? (
              <p className="text-body-sm text-muted-foreground">Nothing was missed</p>
            ) : (
              <ol className="flex flex-col gap-2">
                {data.mostMissed.map((item) => (
                  <li key={item.id} className="flex justify-between gap-2 text-body-sm">
                    <span className="min-w-0 wrap-anywhere">{item.name}</span>
                    <span className="whitespace-nowrap text-muted-foreground tabular-nums">
                      missed {item.missed} of {item.total}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
      {/* Keyed by week, so a different week starts with its own notes (or its own unsaved draft). */}
      <NotesForm
        key={data.week.start}
        data={data}
        draft={drafts[data.week.start]}
        onDraft={keepDraft}
      />
      <LeaveDialog guard={guard} />
    </div>
  );
}
