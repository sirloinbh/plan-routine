import { addDays } from './components/period-nav/periods';
import { isDate } from './components/ui/date-fields';
import { formatDate } from './lib/format';

// What the Plans page and its forms share: the types, the horizons and the labels.
export type PlanHorizon = 'week' | 'twelve_week' | 'year' | 'decade';
export type PlanStatus = 'planned' | 'in_progress' | 'done' | 'dropped';
export type Plan = {
  id: number;
  horizon: PlanHorizon;
  periodStart: string;
  periodEnd: string;
  title: string;
  description: string | null;
  status: PlanStatus;
};
export type PlansData = {
  horizon: PlanHorizon;
  period: { start: string; end: string };
  plans: Plan[];
};

export const plansPath = '/api/plans';

// `title` and `empty` name the period that holds today; `otherTitle` heads any other period of the horizon.
type HorizonInfo = {
  value: PlanHorizon;
  label: string;
  title: string;
  empty: string;
  otherTitle: string;
};
// Non-empty, so the first entry is always there as the fallback.
export const horizons: [HorizonInfo, ...HorizonInfo[]] = [
  {
    value: 'week',
    label: 'This week',
    title: 'This week',
    empty: 'No plans for this week yet',
    otherTitle: 'Week',
  },
  {
    value: 'twelve_week',
    label: 'This 12 weeks',
    title: 'These 12 weeks',
    empty: 'No plans for these 12 weeks yet',
    otherTitle: '12 weeks',
  },
  {
    value: 'year',
    label: 'This year',
    title: 'This year (52 weeks)',
    empty: 'No plans for this year yet',
    otherTitle: 'Year (52 weeks)',
  },
  {
    value: 'decade',
    label: 'Next 10 years',
    title: 'The next 10 years',
    empty: 'No plans for the next 10 years yet',
    otherTitle: '10 years',
  },
];

export const statusLabels: Record<PlanStatus, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  done: 'Done',
  dropped: 'Dropped',
};
export const statusVariants = {
  planned: 'secondary',
  in_progress: 'default',
  done: 'success',
  dropped: 'outline',
} as const;

export const formatRange = (start: string, end: string) =>
  `${formatDate(start)} to ${formatDate(end)}`;

type Period = PlansData['period'];
/** Whether the server accepts `date` as a period start (backend/src/plan-routes.ts). */
export const isPlanDate = (date: string) =>
  isDate(date) && date >= '2000-01-01' && date <= '2999-12-31';

/** Whether `period` is the one the server shows when no date is asked for. */
export const isCurrentPeriod = (horizon: PlanHorizon, { start, end }: Period, today: string) =>
  horizon === 'decade' ? start.slice(0, 4) === today.slice(0, 4) : start <= today && today <= end;

/** A day of the period before (-1) or after (1), or undefined outside the dates the server accepts. */
export function periodBeside(horizon: PlanHorizon, { start, end }: Period, step: -1 | 1) {
  // Ten years can start in any year, so they move one year at a time; steps of ten would skip plans.
  const date =
    horizon === 'decade'
      ? `${Number(start.slice(0, 4)) + step}-01-01`
      : step === -1
        ? addDays(start, -1)
        : addDays(end, 1);
  return isPlanDate(date) ? date : undefined;
}
