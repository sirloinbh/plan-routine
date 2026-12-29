import { act, fireEvent, screen, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { Stats } from './stats';
import { getLive, queryLive } from './test/live';
import { render } from './test/render';

const tally = (start: string, end: string, checked: number, total: number) => ({
  start,
  end,
  checked,
  total,
});

const dailyItem = {
  id: 1,
  name: 'Wake at 6',
  cadence: 'daily',
  category: 'wake',
  sortOrder: 0,
  archived: false,
  checked: 1,
  total: 2,
  streak: { current: 0, best: 1 },
  unit: null,
  targetAmount: null,
  amountTotals: null,
  periods: [
    { start: '2026-10-22', end: '2026-10-22', status: 'open' },
    { start: '2026-10-21', end: '2026-10-21', status: 'missed' },
    { start: '2026-10-20', end: '2026-10-20', status: 'done' },
    { start: '2026-10-19', end: '2026-10-19', status: 'none' },
  ],
};
const weeklyItem = {
  id: 2,
  name: 'Clean',
  cadence: 'weekly',
  category: null,
  sortOrder: 0,
  archived: true,
  checked: 0,
  total: 0,
  streak: { current: 0, best: 0 },
  unit: null,
  targetAmount: null,
  amountTotals: null,
  periods: [{ start: '2026-10-18', end: '2026-10-24', status: 'none' }],
};
const full = {
  today: '2026-10-22',
  daily: {
    weeks: [tally('2026-10-18', '2026-10-24', 2, 3), tally('2026-10-11', '2026-10-17', 0, 0)],
    months: [{ month: '2026-10', ...tally('2026-10-01', '2026-10-31', 7, 7) }],
  },
  weekly: [tally('2026-10-18', '2026-10-24', 0, 2)],
  fourWeek: [tally('2026-10-18', '2026-11-14', 0, 0)],
  twelveWeek: [tally('2026-10-18', '2027-01-09', 1, 4)],
  trend: {
    weeks: [tally('2026-10-18', '2026-10-24', 2, 4), tally('2026-10-11', '2026-10-17', 0, 0)],
    fourWeeks: [tally('2026-10-18', '2026-11-14', 3, 5)],
  },
  items: [dailyItem, weeklyItem],
};

// A plain object rather than a Response resolves in microtasks only, so flush() is exact.
function statsApi(body: unknown = full) {
  let answer = body;
  let failing = false;
  let held: (() => void) | null = null;
  let holdNext = false;
  const calls = vi.fn();
  const reply = (status: number, value: unknown) =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(value) });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      calls(url, init?.method ?? 'GET');
      if (failing) return reply(500, { error: 'A server error occurred' });
      const response = reply(200, answer);
      if (!holdNext) return response;
      holdNext = false;
      return new Promise((resolve) => {
        held = () => resolve(response);
      });
    }),
  );
  return {
    calls,
    setAnswer: (value: unknown) => (answer = value),
    fail: (value = true) => (failing = value),
    holdNext: () => (holdNext = true),
    release: () => held?.(),
  };
}

// The query layer tells the screen about a result one timer tick after the answer arrives.
const tick = () => new Promise((resolve) => setTimeout(resolve));
const flush = () =>
  act(async () => {
    await tick();
    await tick();
  });
const rates = (title: string) => screen.getByRole('region', { name: `${title} completion rates` });
const showPageAgain = () =>
  act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await tick();
    await tick();
  });

test('each cadence shows its rate with the counts behind it', async () => {
  statsApi();
  render(<Stats />);
  await flush();
  expect(within(rates('Daily routines by week')).getByText(/^67%/)).toHaveTextContent('2/3');
  expect(within(rates('Daily routines by month')).getByText(/^100%/)).toHaveTextContent('7/7');
  expect(within(rates('Daily routines by month')).getByText('October 2026')).toBeVisible();
  expect(within(rates('Weekly routines')).getByText(/^0%/)).toHaveTextContent('0/2');
  expect(within(rates('12-week routines')).getByText(/^25%/)).toHaveTextContent('1/4');
});

test('a period with nothing to count says no record rather than 0%', async () => {
  statsApi();
  render(<Stats />);
  await flush();
  expect(within(rates('4-week routines')).getByText('No records')).toBeInTheDocument();
  expect(within(rates('4-week routines')).queryByText(/%/)).not.toBeInTheDocument();
  expect(within(rates('Daily routines by week')).getByText('No records')).toBeInTheDocument();
});

test('a real 0% stays different from no record', async () => {
  statsApi();
  render(<Stats />);
  await flush();
  expect(within(rates('Weekly routines')).queryByText('No records')).not.toBeInTheDocument();
});

test('each routine shows its rate and history, oldest first, with every state in words', async () => {
  statsApi();
  render(<Stats />);
  await flush();
  // In words, in the list that opens under the row, rather than only in a hover title.
  const history = within(screen.getByRole('list', { name: 'Wake at 6 recent history' }));
  expect(history.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
    'Oct 19, 2026Not applicable',
    'Oct 20, 2026Done',
    'Oct 21, 2026Not done',
    'Oct 22, 2026In progress',
  ]);
  expect(screen.getByText('Wake at 6 by period').tagName).toBe('SUMMARY');
  // The strip of marks is for the eye only: its cells are not read out as list items.
  const wakeCard = within(screen.getByRole('region', { name: 'Wake-up history' }));
  expect(wakeCard.queryByRole('listitem', { name: /Done/ })).not.toBeInTheDocument();
  expect(wakeCard.getAllByRole('list').map((list) => list.getAttribute('aria-label'))).toEqual([
    null,
    'Wake at 6 recent history',
  ]);
  const card = within(screen.getByRole('region', { name: 'Wake-up history' }));
  expect(card.getByText('Wake at 6')).toBeInTheDocument();
  expect(card.getByText(/^50%/)).toHaveTextContent('1/2');
});

test('an archived routine is marked, and one with nothing to count says so', async () => {
  statsApi();
  render(<Stats />);
  await flush();
  const card = within(screen.getByRole('region', { name: 'Weekly routines history' }));
  expect(card.getByText('Archived')).toBeInTheDocument();
  expect(card.getByText('No records')).toBeInTheDocument();
});

test('with no routines at all it says there is no history yet', async () => {
  statsApi({ ...full, items: [] });
  render(<Stats />);
  await flush();
  expect(screen.getByText('No history yet')).toBeInTheDocument();
});

test('the bar length matches the rate, row by row', async () => {
  statsApi();
  const { container } = render(<Stats />);
  await flush();
  // Every rate row: its label and its bar width, or the words shown when there is nothing to count.
  // An array in page order, because two sections can share a label (a daily week and a weekly period).
  const rows = [...container.querySelectorAll<HTMLElement>('li.grid')].map((row) => [
    row.firstElementChild?.textContent,
    row.querySelector<HTMLElement>('span.bg-primary')?.style.width ?? 'No records',
  ]);
  expect(rows).toEqual([
    ['Oct 18 – Oct 24', '67%'],
    ['Oct 11 – Oct 17', 'No records'],
    ['October 2026', '100%'],
    ['Oct 18 – Oct 24', '0%'],
    ['Oct 18 – Nov 14', 'No records'],
    ['Oct 18 – Jan 9', '25%'],
  ]);
});

test('rounding never claims all or nothing while neither is true', async () => {
  statsApi({
    ...full,
    weekly: [
      tally('2026-10-18', '2026-10-24', 216, 217),
      tally('2026-10-11', '2026-10-17', 1, 217),
      tally('2026-10-04', '2026-10-10', 217, 217),
      tally('2026-09-27', '2026-10-03', 0, 217),
    ],
  });
  render(<Stats />);
  await flush();
  const rows = within(rates('Weekly routines'))
    .getAllByRole('listitem')
    .map((row) => row.textContent);
  expect(rows[0]).toContain('99%');
  expect(rows[1]).toContain('1%');
  expect(rows[2]).toContain('100%');
  expect(rows[3]).toContain('0%');
});

test('this page only reads', async () => {
  const api = statsApi();
  render(<Stats />);
  await flush();
  expect(api.calls.mock.calls.every(([, method]) => method === 'GET')).toBe(true);
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});

test('a failed first load offers a retry', async () => {
  const api = statsApi();
  api.fail();
  render(<Stats />);
  await flush();
  expect(getLive('alert')).toHaveTextContent('A server error occurred');
  api.fail(false);
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  await flush();
  expect(rates('Weekly routines')).toBeVisible();
  expect(queryLive('alert')).toBeNull();
});

test('a failed reload keeps what is on screen and offers a retry', async () => {
  const api = statsApi();
  render(<Stats />);
  await flush();
  api.fail();
  await showPageAgain();
  expect(getLive('alert')).toBeInTheDocument();
  expect(rates('Weekly routines')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
});

test('a page shown again picks up new numbers', async () => {
  const api = statsApi();
  render(<Stats />);
  await flush();
  api.setAnswer({ ...full, weekly: [tally('2026-10-18', '2026-10-24', 1, 2)] });
  await showPageAgain();
  expect(within(rates('Weekly routines')).getByText(/^50%/)).toHaveTextContent('1/2');
});

test('a slow older answer does not replace a newer one', async () => {
  const api = statsApi();
  render(<Stats />);
  await flush();
  api.holdNext();
  await showPageAgain();
  api.setAnswer({ ...full, weekly: [tally('2026-10-18', '2026-10-24', 2, 2)] });
  await showPageAgain();
  expect(within(rates('Weekly routines')).getByText(/^100%/)).toBeInTheDocument();
  api.release();
  await flush();
  expect(within(rates('Weekly routines')).getByText(/^100%/)).toBeInTheDocument();
});

test('an open window reloads when the date changes, and not before', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-10-22T03:00:00Z'));
  const api = statsApi();
  render(<Stats />);
  await flush();
  const before = api.calls.mock.calls.length;
  await act(async () => {
    vi.advanceTimersByTime(5 * 60_000);
    await new Promise((resolve) => setTimeout(resolve));
  });
  expect(api.calls.mock.calls.length).toBe(before);
  vi.setSystemTime(new Date('2026-10-23T03:00:00Z'));
  api.setAnswer({ ...full, today: '2026-10-23' });
  await act(async () => {
    vi.advanceTimersByTime(60_000);
    await new Promise((resolve) => setTimeout(resolve));
  });
  expect(api.calls.mock.calls.length).toBe(before + 1);
});

test('a routine with a unit lists its amount totals by week and four-week period', async () => {
  const totals = (list: [string, string, number][]) =>
    list.map(([start, end, total]) => ({ start, end, total, dueDays: 7 }));
  statsApi({
    ...full,
    items: [
      {
        ...dailyItem,
        unit: 'pages',
        targetAmount: 20,
        amountTotals: {
          weeks: totals([
            ['2026-10-18', '2026-10-24', 35.5],
            ['2026-10-11', '2026-10-17', 10],
          ]),
          fourWeeks: totals([['2026-10-18', '2026-11-14', 35.5]]),
        },
      },
    ],
  });
  render(<Stats />);
  await flush();
  expect(
    screen.getByText(/Wake at 6 amounts \(pages, target 20\) — this week 35.5, these 4 weeks 35.5/),
  ).toBeInTheDocument();
  const weekly = screen.getByRole('list', { name: 'Wake at 6 weekly totals' });
  expect(weekly).toHaveTextContent('35.5 pages');
  expect(weekly).toHaveTextContent('10 pages');
  expect(screen.getByRole('list', { name: 'Wake at 6 four-week totals' })).toHaveTextContent(
    '35.5 pages',
  );
});

test('each item shows its current and best streak in its own unit', async () => {
  statsApi({
    ...full,
    items: [
      { ...dailyItem, streak: { current: 1, best: 4 } },
      { ...weeklyItem, archived: false, streak: { current: 2, best: 2 } },
    ],
  });
  render(<Stats />);
  await flush();
  expect(screen.getByText('Streak 1 day · best 4 days')).toBeVisible();
  expect(screen.getByText('Streak 2 weeks · best 2 weeks')).toBeVisible();
});

test('the trend charts are figures with a table that lists every value', async () => {
  statsApi();
  render(<Stats />);
  await flush();
  const weekly = screen.getByRole('region', { name: 'Weekly trend (12 weeks) trend' });
  expect(within(weekly).getByRole('figure', { name: 'Weekly trend (12 weeks)' })).toBeVisible();
  // The newest week is first in the data; the chart reads oldest first, and an empty week is a gap, not 0%.
  const table = within(weekly).getByRole('table', { hidden: true });
  expect(within(table).getAllByRole('row')).toHaveLength(3);
  expect(table).toHaveTextContent('50% (2/4)');
  expect(table).toHaveTextContent('—');
  const fourWeek = screen.getByRole('region', { name: '4-week trend (6 periods) trend' });
  expect(fourWeek).toHaveTextContent('60% (3/5)');
});

test('a trend with no records says so instead of drawing a line', async () => {
  const empty = [tally('2026-10-18', '2026-10-24', 0, 0)];
  statsApi({ ...full, trend: { weeks: empty, fourWeeks: empty } });
  render(<Stats />);
  await flush();
  const weekly = screen.getByRole('region', { name: 'Weekly trend (12 weeks) trend' });
  expect(weekly).toHaveTextContent('No records yet');
  expect(within(weekly).queryByRole('figure')).toBeNull();
});

test('three key numbers lead the page: this week, the best streak and the active routines (#412)', async () => {
  statsApi({
    ...full,
    trend: {
      ...full.trend,
      weeks: [
        tally('2026-10-18', '2026-10-24', 3, 4),
        tally('2026-10-11', '2026-10-17', 2, 4),
        tally('2026-10-04', '2026-10-10', 0, 0),
      ],
    },
    items: [
      { ...dailyItem, streak: { current: 1, best: 4 } },
      { ...weeklyItem, archived: false, streak: { current: 2, best: 2 } },
    ],
  });
  render(<Stats />);
  await flush();
  const kpis = screen.getByRole('group', { name: 'Key numbers' });
  const card = (label: string) =>
    within(kpis).getByText(label).closest('[data-slot="kpi-card"]') as HTMLElement;
  expect(card('Completion this week')).toHaveTextContent('75%');
  expect(card('Completion this week')).toHaveTextContent('Up: 25 points vs last week');
  expect(card('Completion this week')).toHaveTextContent('3/4 done');
  expect(
    within(card('Completion this week')).getByRole('img', { name: 'Last 2 weeks' }),
  ).toBeVisible();
  expect(card('Best streak')).toHaveTextContent(/4s*days/);
  expect(card('Best streak')).toHaveTextContent('Wake at 6');
  expect(card('Routines active')).toHaveTextContent('2');
  expect(card('Routines active')).toHaveTextContent('1 daily · 1 weekly');
});

test('with no records the key numbers say so instead of 0% (#412)', async () => {
  statsApi({
    ...full,
    trend: { ...full.trend, weeks: [tally('2026-10-18', '2026-10-24', 0, 0)] },
    items: [],
  });
  render(<Stats />);
  await flush();
  const kpis = screen.getByRole('group', { name: 'Key numbers' });
  expect(within(kpis).getByText('Completion this week').parentElement).toHaveTextContent('–');
  expect(within(kpis).getByText('No records yet')).toBeVisible();
  expect(within(kpis).getByText('None yet')).toBeVisible();
});

test('a routine row has a sparkline of its last periods that counted (#412)', async () => {
  statsApi({ ...full, items: [dailyItem] });
  render(<Stats />);
  await flush();
  // Open and not-applicable periods are left out: one done and one missed remain.
  expect(
    screen.getByRole('img', { name: 'Wake at 6: last 2 periods, 1 done' }),
  ).toBeInTheDocument();
  expect(screen.getByText('Last 2 periods: 1 done')).toBeVisible();
});

test('a daily routine with a target shows each period against target times its due days, in words too (#412)', async () => {
  statsApi({
    ...full,
    items: [
      {
        ...dailyItem,
        unit: 'pages',
        targetAmount: 20,
        amountTotals: {
          weeks: [{ start: '2026-10-18', end: '2026-10-24', total: 35.5, dueDays: 7 }],
          fourWeeks: [{ start: '2026-10-18', end: '2026-11-14', total: 35.5, dueDays: 28 }],
        },
      },
      // Three days a week, all done: its full target, not three sevenths of it (#529).
      {
        ...dailyItem,
        id: 90,
        name: 'Read',
        unit: 'pages',
        targetAmount: 20,
        amountTotals: {
          weeks: [
            { start: '2026-10-18', end: '2026-10-24', total: 60, dueDays: 3 },
            // Every due day skipped: nothing was asked for.
            { start: '2026-10-11', end: '2026-10-17', total: 0, dueDays: 0 },
          ],
          fourWeeks: [],
        },
      },
      // A weekly routine's target is not per day, so it has totals only.
      {
        ...weeklyItem,
        archived: false,
        unit: 'km',
        targetAmount: 5,
        amountTotals: {
          weeks: [{ start: '2026-10-18', end: '2026-10-24', total: 5, dueDays: null }],
          fourWeeks: [],
        },
      },
    ],
  });
  render(<Stats />);
  await flush();
  const weekly = screen.getByRole('list', { name: 'Wake at 6 weekly totals' });
  expect(weekly).toHaveTextContent('35.5 of 140 pages (25%)');
  expect(screen.getByRole('list', { name: 'Wake at 6 four-week totals' })).toHaveTextContent(
    '35.5 of 560 pages (6%)',
  );
  const [full100, none] = within(
    screen.getByRole('list', { name: 'Read weekly totals' }),
  ).getAllByRole('listitem');
  expect(full100).toHaveTextContent('60 of 60 pages (100%)');
  expect(none).not.toHaveTextContent(' of ');
  expect(screen.getByRole('list', { name: 'Clean weekly totals' })).not.toHaveTextContent(' of ');
});
