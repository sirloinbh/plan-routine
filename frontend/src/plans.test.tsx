import { configure, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Link } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';

import { addDays, weekStart } from './components/period-nav/periods';
import { formatDate, serviceToday } from './lib/format';
import { Plans } from './plans';
import { isCurrentPeriod, periodBeside } from './plans-data';
import { findLive } from './test/live';
import { renderInRouter as render } from './test/router';

configure({ reactStrictMode: true });

const plan = (id: number, horizon: string, title: string, extra: object = {}) => ({
  id,
  horizon,
  periodStart: '2026-10-18',
  periodEnd: '2026-10-24',
  title,
  description: null,
  status: 'planned',
  ...extra,
});

const periods = {
  week: { start: '2026-10-18', end: '2026-10-24' },
  twelve_week: { start: '2026-10-18', end: '2027-01-09' },
  year: { start: '2026-10-18', end: '2027-10-16' },
  decade: { start: '2026-01-01', end: '2035-12-31' },
} as const;

type Row = ReturnType<typeof plan>;

function plansApi(rows: Row[], failFirst = false) {
  let failing = failFirst;
  const urls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      urls.push(url);
      const horizon = new URL(url, 'http://x').searchParams.get('horizon') as keyof typeof periods;
      if (failing) {
        return Promise.resolve({
          ok: false,
          status: 500,
          json: () => Promise.resolve({ error: 'The server failed' }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            horizon,
            period: periods[horizon],
            plans: rows.filter((row) => row.horizon === horizon),
          }),
      });
    }),
  );
  return { urls, recover: () => (failing = false) };
}

afterEach(() => vi.unstubAllGlobals());

test('shows four tabs and starts on this week with its period range', async () => {
  const { urls } = plansApi([plan(1, 'week', 'Finish the report')]);
  render(<Plans />);
  const tabs = screen.getByRole('radiogroup', { name: 'Plan horizon' });
  expect(
    within(tabs)
      .getAllByRole('radio')
      .map((tab) => tab.textContent),
  ).toEqual(['This week', 'This 12 weeks', 'This year', 'Next 10 years']);
  expect(await screen.findByText('Finish the report')).toBeInTheDocument();
  // Once in the tab header and once on the plan.
  expect(screen.getAllByText('Oct 18, 2026 to Oct 24, 2026')).toHaveLength(2);
  expect(urls[0]).toBe('/api/plans?horizon=week');
  // The tab title is the level-2 heading itself, not an h2 inside the card's h3 (#380).
  const title = screen.getByRole('heading', { level: 2, name: 'This week' });
  expect(title.closest('h3')).toBeNull();
});

test('each tab lists only the plans of its horizon, with status, description and period', async () => {
  plansApi([
    plan(1, 'week', 'Week plan'),
    plan(2, 'twelve_week', 'Quarter plan', {
      status: 'in_progress',
      description: 'Ship the app',
      periodEnd: '2027-01-09',
    }),
    plan(3, 'year', 'Year plan', { status: 'done', periodEnd: '2027-10-16' }),
    plan(4, 'decade', 'Decade plan', {
      status: 'dropped',
      periodStart: '2026-01-01',
      periodEnd: '2035-12-31',
    }),
  ]);
  render(<Plans />);
  expect(await screen.findByText('Week plan')).toBeInTheDocument();
  expect(screen.queryByText('Quarter plan')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'This 12 weeks' }));
  const quarter = (await screen.findByText('Quarter plan')).closest('li')!;
  expect(within(quarter).getByText('In progress')).toBeInTheDocument();
  expect(within(quarter).getByText('Ship the app')).toBeInTheDocument();
  expect(within(quarter).getByText('Oct 18, 2026 to Jan 9, 2027')).toBeInTheDocument();
  expect(screen.queryByText('Week plan')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'This year' }));
  expect(await screen.findByText('Year plan')).toBeInTheDocument();
  expect(screen.getByText('Done')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'Next 10 years' }));
  expect(await screen.findByText('Decade plan')).toBeInTheDocument();
  expect(screen.getByText('Dropped')).toBeInTheDocument();
  expect(screen.getAllByText('Jan 1, 2026 to Dec 31, 2035')).toHaveLength(2);
});

test('an empty tab shows its own empty state', async () => {
  plansApi([]);
  render(<Plans />);
  expect(await screen.findByText('No plans for this week yet')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('radio', { name: 'Next 10 years' }));
  expect(await screen.findByText('No plans for the next 10 years yet')).toBeInTheDocument();
});

test('?horizon= opens that tab, also while the page is open (#541)', async () => {
  plansApi([plan(1, 'week', 'Week plan'), plan(2, 'year', 'Year plan')]);
  render(
    <>
      <Link to="/plans?horizon=year">Year result</Link>
      <Plans />
    </>,
    '/plans?horizon=century',
  );
  // An unknown horizon is the plain page.
  expect(await screen.findByText('Week plan')).toBeInTheDocument();
  const open = async () => {
    fireEvent.click(screen.getByRole('link', { name: 'Year result' }));
    expect(await screen.findByText('Year plan')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'This year' })).toBeChecked();
  };
  await open();
  fireEvent.click(screen.getByRole('radio', { name: 'This week' }));
  expect(await screen.findByText('Week plan')).toBeInTheDocument();
  await open();
});

test('shows a loading region first', () => {
  plansApi([]);
  render(<Plans />);
  expect(screen.getByRole('status', { name: 'Loading plans' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
});

test('a failed load shows the error and a retry button that loads the plans', async () => {
  const api = plansApi([plan(1, 'week', 'Finish the report')], true);
  render(<Plans />);
  expect(await findLive('alert')).toHaveTextContent('The server failed');
  api.recover();
  fireEvent.click(screen.getByRole('button', { name: 'Reload plans' }));
  expect(await screen.findByText('Finish the report')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reload plans' })).not.toBeInTheDocument();
});

// A server that keeps plans per week, and per start year for ten years, like the real one (#540).
function periodApi(seed: { title: string; start: string; horizon?: string }[]) {
  const periodOf = (horizon: string, date: string) =>
    horizon === 'decade'
      ? { start: `${date.slice(0, 4)}-01-01`, end: `${Number(date.slice(0, 4)) + 9}-12-31` }
      : { start: weekStart(date), end: addDays(weekStart(date), 6) };
  const row = (id: number, horizon: string, date: string, title: string, status = 'planned') => {
    const period = periodOf(horizon, date);
    return plan(id, horizon, title, { status, periodStart: period.start, periodEnd: period.end });
  };
  const rows = seed.map((item, id) => row(id, item.horizon ?? 'week', item.start, item.title));
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const answer = (body: unknown) =>
        Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
      if (init?.method === 'POST' || init?.method === 'PATCH') {
        const body = JSON.parse(init.body as string) as Record<string, string>;
        const id = init.method === 'POST' ? rows.length : Number(url.split('/').at(-1));
        const horizon = body['horizon'] ?? rows[id]!.horizon;
        const date = body['periodStart'] ?? serviceToday();
        rows[id] = row(id, horizon, date, body['title']!, body['status']);
        return answer({ plan: rows[id] });
      }
      const params = new URL(url, 'http://x').searchParams;
      const horizon = params.get('horizon')!;
      const period = periodOf(horizon, params.get('periodStart') ?? serviceToday());
      return answer({
        horizon,
        period,
        // A ten-year plan is listed in each of its ten years (#528).
        plans: rows.filter(
          (r) =>
            r.horizon === horizon && r.periodStart <= period.start && period.start <= r.periodEnd,
        ),
      });
    }),
  );
}
const thisWeek = () => weekStart(serviceToday());
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

test('previous, next and current move the period, and last week can be marked done (#540)', async () => {
  periodApi([
    { title: 'Now', start: thisWeek() },
    { title: 'Leftover', start: addDays(thisWeek(), -7) },
  ]);
  render(<Plans />);
  await screen.findByText('Now');
  const current = screen.getByRole('button', { name: 'Current' });
  expect(current).toHaveAttribute('aria-disabled', 'true');

  const previous = screen.getByRole('button', { name: 'Previous' });
  previous.focus();
  press('Previous');
  await screen.findByText('Leftover');
  expect(previous).toHaveFocus();
  expect(screen.getByRole('heading', { level: 2, name: 'Week' })).toBeInTheDocument();
  expect(screen.queryByText('Now')).not.toBeInTheDocument();
  press('Edit Leftover');
  const dialog = await screen.findByRole('dialog', { name: 'Edit plan' });
  fireEvent.change(within(dialog).getByLabelText('Status'), { target: { value: 'done' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  // Still on last week, with the new status.
  expect(await screen.findByText('Done')).toBeInTheDocument();
  expect(screen.getByText('Leftover')).toBeInTheDocument();

  press('Next');
  await screen.findByText('Now');
  expect(screen.getByRole('heading', { level: 2, name: 'This week' })).toBeInTheDocument();
  press('Next');
  expect(await screen.findByText('No plans for this period yet')).toBeInTheDocument();
  press('Current');
  expect(await screen.findByText('Now')).toBeInTheDocument();
});

test('a plan saved for next week is on screen right after saving (#540)', async () => {
  periodApi([]);
  render(<Plans />);
  await screen.findByText('No plans for this week yet');
  press('Add plan');
  const dialog = await screen.findByRole('dialog', { name: 'Add plan' });
  const nextWeek = addDays(thisWeek(), 7);
  fireEvent.change(within(dialog).getByLabelText('Title'), { target: { value: 'Ahead' } });
  // Any day of the week; the server answers with its start.
  fireEvent.change(within(dialog).getByLabelText('Period start'), {
    target: { value: addDays(nextWeek, 2) },
  });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Add plan' }));
  expect(await screen.findByText('Ahead')).toBeInTheDocument();
  const range = `${formatDate(nextWeek)} to ${formatDate(addDays(nextWeek, 6))}`;
  expect(screen.getAllByText(range)).toHaveLength(2);
});

test('editing a ten-year plan of an earlier year keeps the page on this year (#540)', async () => {
  const year = Number(serviceToday().slice(0, 4));
  periodApi([{ title: 'Own a home', start: `${year - 3}-01-01`, horizon: 'decade' }]);
  render(<Plans />, '/plans?horizon=decade');
  await screen.findByText('Own a home');
  press('Edit Own a home');
  const dialog = await screen.findByRole('dialog', { name: 'Edit plan' });
  fireEvent.change(within(dialog).getByLabelText('Status'), { target: { value: 'done' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(await screen.findByText('Done')).toBeInTheDocument();
  expect(screen.getByRole('heading', { level: 2, name: 'The next 10 years' })).toBeInTheDocument();
});

test('?periodStart= opens the period of a search result; a wrong date is ignored (#540)', async () => {
  const old = addDays(thisWeek(), -70);
  periodApi([
    { title: 'Old plan', start: old },
    { title: 'Now', start: thisWeek() },
  ]);
  render(
    <>
      <Link to={`/plans?horizon=week&periodStart=${old}`}>Old result</Link>
      <Plans />
    </>,
    '/plans?horizon=week&periodStart=2026-02-30',
  );
  await screen.findByText('Now');
  fireEvent.click(screen.getByRole('link', { name: 'Old result' }));
  expect(await screen.findByText('Old plan')).toBeInTheDocument();
});

test('ten-year periods move one year at a time, and moves stop at the accepted dates (#540)', () => {
  const decade = { start: '2026-01-01', end: '2035-12-31' };
  expect(periodBeside('decade', decade, 1)).toBe('2027-01-01');
  expect(periodBeside('decade', decade, -1)).toBe('2025-01-01');
  expect(isCurrentPeriod('decade', decade, '2027-01-01')).toBe(false);
  const first = { start: '1999-12-26', end: '2000-01-01' };
  expect(periodBeside('week', first, -1)).toBeUndefined();
  expect(periodBeside('week', first, 1)).toBe('2000-01-02');
});
