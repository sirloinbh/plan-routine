import { type MouseEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

import { LoadingRegion, RetryButton } from './components/load-state/load-state';
import { Badge } from './components/ui/badge';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { ConfirmDialog } from './components/ui/confirm-dialog';
import { EmptyState } from './components/ui/empty-state';
import { Notice } from './components/ui/notice';
import { SegmentedControl } from './components/ui/segmented-control';
import { serviceToday } from './lib/format';
import { apiKey, useApiMutation, useApiQuery } from './lib/query';
import { errorText, useNotice } from './lib/use-notice';
import { useReturnFocus } from './lib/use-return-focus';
import { PlanForm, type PlanFormTarget } from './plan-form';
import {
  formatRange,
  horizons,
  isCurrentPeriod,
  isPlanDate,
  periodBeside,
  type Plan,
  type PlanHorizon,
  type PlansData,
  plansPath,
  statusLabels,
  statusVariants,
} from './plans-data';

type EditPlan = (plan: Plan, event: MouseEvent<HTMLElement>) => void;

function PlanRow({
  plan,
  onEdit,
  onDelete,
}: {
  plan: Plan;
  onEdit: EditPlan;
  onDelete: (plan: Plan) => Promise<unknown>;
}) {
  // The failure shows inside the confirm dialog, which hides the rest of the page from screen readers while open.
  const deleteNotice = useNotice();
  const confirmDelete = async () => {
    deleteNotice.clear();
    try {
      await onDelete(plan);
    } catch (cause) {
      deleteNotice.error(cause, 'Could not delete the plan');
      throw cause;
    }
  };
  return (
    <li className="flex flex-col gap-1 border-b py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-body font-medium">{plan.title}</span>
        <Badge variant={statusVariants[plan.status]}>{statusLabels[plan.status]}</Badge>
        <span className="ml-auto flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Edit ${plan.title}`}
            onClick={(event) => onEdit(plan, event)}
          >
            Edit
          </Button>
          <ConfirmDialog
            title="Delete this plan?"
            description={
              <>
                {`"${plan.title}" will be removed. This cannot be undone.`}
                {/* The description is a <p>, so the live region is an inline span, not the block Notice (#380). */}
                <span role="alert" className="mt-2 block text-destructive empty:mt-0">
                  {deleteNotice.notice?.kind === 'error' ? deleteNotice.notice.text : null}
                </span>
              </>
            }
            onConfirm={confirmDelete}
            trigger={
              <Button type="button" variant="outline" size="sm" aria-label={`Delete ${plan.title}`}>
                Delete
              </Button>
            }
          />
        </span>
      </div>
      {plan.description && (
        <p className="text-body-sm whitespace-pre-line text-muted-foreground">{plan.description}</p>
      )}
      <p className="text-caption text-muted-foreground">
        {formatRange(plan.periodStart, plan.periodEnd)}
      </p>
    </li>
  );
}

function HorizonPlans({
  horizon,
  date,
  onMove,
  onEdit,
  onDelete,
  onLoaded,
}: {
  horizon: (typeof horizons)[number];
  /** A day of the period to show; undefined is the current period, which the server chooses. */
  date: string | undefined;
  onMove: (date: string | undefined) => void;
  onEdit: EditPlan;
  onDelete: (plan: Plan) => Promise<unknown>;
  onLoaded: (periodStart: string | undefined) => void;
}) {
  const path = `${plansPath}?horizon=${horizon.value}${date ? `&periodStart=${date}` : ''}`;
  // Asked for again when the tab opens: a new period starts with no plans.
  const query = useApiQuery<PlansData>(apiKey(plansPath, horizon.value, date), path, {
    staleTime: 0,
  });
  const data = query.data;
  const periodStart = data?.period.start;
  useEffect(() => onLoaded(periodStart), [onLoaded, periodStart]);
  const current =
    !date || Boolean(data && isCurrentPeriod(horizon.value, data.period, serviceToday()));
  const previous = data && periodBeside(horizon.value, data.period, -1);
  const next = data && periodBeside(horizon.value, data.period, 1);
  // aria-disabled, not disabled: a button that is off while the next period loads keeps the keyboard focus.
  const moves = [
    { label: 'Previous', off: !previous, move: () => onMove(previous) },
    { label: 'Current', off: current, move: () => onMove(undefined) },
    { label: 'Next', off: !next, move: () => onMove(next) },
  ];
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle asHeading="h2">{current ? horizon.title : horizon.otherTitle}</CardTitle>
          <div role="group" aria-label="Period" className="flex flex-wrap gap-2">
            {moves.map(({ label, off, move }) => (
              <Button
                key={label}
                type="button"
                variant="outline"
                size="sm"
                aria-disabled={off || undefined}
                onClick={() => !off && move()}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
        {data && (
          <p className="text-body-sm text-muted-foreground">
            {formatRange(data.period.start, data.period.end)}
          </p>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Notice
          notice={query.error ? { kind: 'error', text: errorText(query.error) } : undefined}
        />
        {query.isError && (
          <RetryButton className="self-start" onRetry={() => void query.refetch()}>
            Reload plans
          </RetryButton>
        )}
        {!data && !query.isError && <LoadingRegion label="Loading plans" />}
        {data && data.plans.length === 0 && (
          <EmptyState
            title={current ? horizon.empty : 'No plans for this period yet'}
            description="Choose the Add plan button to write the first one."
            headingLevel="h3"
          />
        )}
        {data && data.plans.length > 0 && (
          <ul aria-label={`Plans: ${horizon.title}`}>
            {data.plans.map((plan) => (
              <PlanRow key={plan.id} plan={plan} onEdit={onEdit} onDelete={onDelete} />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function Plans() {
  const { search, key } = useLocation();
  const params = new URLSearchParams(search);
  const asked = params.get('horizon');
  const linked = horizons.find((item) => item.value === asked)?.value;
  const date = params.get('periodStart') ?? '';
  // ?horizon=year opens that tab at every visit, also from a search on this page (#541), and
  // &periodStart= the period of that date (#540). A tab or period chosen here is not
  // written to the address: a saved plan changes the tab while the form's leave guard still owns the history entry.
  return (
    <PlansFrom
      key={linked ? key : 'week'}
      start={linked ?? 'week'}
      startDate={linked && isPlanDate(date) ? date : undefined}
    />
  );
}

function PlansFrom({ start, startDate }: { start: PlanHorizon; startDate: string | undefined }) {
  const [selected, setSelected] = useState<PlanHorizon>(start);
  // A day of the period on screen; undefined is the current period.
  const [date, setDate] = useState(startDate);
  const [form, setForm] = useState<PlanFormTarget | null>(null);
  // The start of the period the open tab shows, so a new plan lands in what the owner is looking at.
  const [periodStart, setPeriodStart] = useState<string | undefined>(undefined);
  const { notice, status, clear } = useNotice();
  // The form opens by state, so its opener is remembered here; a plan that left the list hands over to Add plan (#550).
  const addButton = useRef<HTMLButtonElement>(null);
  const { remember, onCloseAutoFocus } = useReturnFocus(addButton);
  const remove = useApiMutation<{ id: number }, Plan>(
    (plan) => ({ path: `${plansPath}/${plan.id}`, method: 'DELETE' }),
    { invalidate: [apiKey(plansPath)] },
  );
  const horizon = horizons.find((item) => item.value === selected) ?? horizons[0];
  const onLoaded = useCallback((start: string | undefined) => setPeriodStart(start), []);

  const deletePlan = async (plan: Plan) => {
    clear();
    // A rejection keeps the confirm dialog open, and the row shows the error there.
    await remove.mutateAsync(plan);
    status(`Deleted "${plan.title}"`);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          label="Plan horizon"
          options={horizons.map(({ value, label }) => ({ value, label }))}
          value={selected}
          onValueChange={(value) => {
            clear();
            setPeriodStart(undefined);
            setDate(undefined);
            setSelected(value);
          }}
        />
        <Button
          ref={addButton}
          type="button"
          onClick={(event) => {
            clear();
            remember(event);
            setForm({ horizon: selected, periodStart: periodStart ?? date ?? '' });
          }}
        >
          Add plan
        </Button>
      </div>
      <Notice notice={notice} />
      <HorizonPlans
        key={horizon.value}
        horizon={horizon}
        date={date}
        onMove={(target) => {
          clear();
          setDate(target);
        }}
        onEdit={(plan, event) => {
          clear();
          remember(event);
          setForm({ plan });
        }}
        onDelete={deletePlan}
        onLoaded={onLoaded}
      />
      {form && (
        <PlanForm
          // A new form for each plan or period, so its fields start from that plan.
          key={'plan' in form ? form.plan.id : 'new'}
          target={form}
          onClose={() => setForm(null)}
          onCloseAutoFocus={onCloseAutoFocus}
          onSaved={(plan, added) => {
            setForm(null);
            // The plan shows on its own tab and period; the lists reload through the invalidation. A period on screen
            // that lists the plan stays: a ten-year plan is in the list of each of its ten years (#528).
            const listed =
              plan.horizon === selected &&
              periodStart !== undefined &&
              plan.periodStart <= periodStart &&
              periodStart <= plan.periodEnd;
            if (!listed) setDate(plan.periodStart);
            setSelected(plan.horizon);
            status(added ? `Added "${plan.title}"` : `Saved "${plan.title}"`);
          }}
        />
      )}
    </div>
  );
}
