import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';
import { findLive } from './test/live';

// The pages are lazy chunks (#401); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

const emptyChecklist = {
  date: '2026-10-26',
  today: '2026-10-26',
  previousDate: '2026-10-25',
  nextDate: null,
  period: { start: '2026-10-26', end: '2026-10-26' },
  remainingDays: 0,
  endsSoon: false,
  items: [],
};

const emptyDiary = {
  date: '2026-10-26',
  today: '2026-10-26',
  previousDate: '2026-10-25',
  nextDate: null,
  progress: { checked: 0, total: 0 },
  routines: [],
  entry: null,
};

const emptyGoals = {
  today: '2026-10-26',
  remainingWeeks: 12,
  current: { period: { start: '2026-10-25', end: '2027-01-16' }, goals: [] },
  past: [],
};

const emptyMonth = {
  today: '2026-10-26',
  month: '2026-10',
  previousMonth: '2026-09',
  nextMonth: null,
  days: [{ date: '2026-10-26', checked: 0, total: 0, hasDiary: false }],
};
const emptyDay = {
  date: '2026-10-26',
  today: '2026-10-26',
  progress: { checked: 0, total: 0 },
  routines: [],
  diary: null,
};

const emptyStats = {
  today: '2026-10-26',
  daily: { weeks: [], months: [] },
  weekly: [],
  fourWeek: [],
  twelveWeek: [],
  trend: { weeks: [], fourWeeks: [] },
  items: [],
};

const emptyReview = {
  today: '2026-10-26',
  week: { start: '2026-10-25', end: '2026-10-31' },
  previousWeek: '2026-10-18',
  nextWeek: null,
  rate: { checked: 0, total: 0 },
  mostMissed: [],
  notes: { wentWell: null, toChange: null },
};

const pageData = (url: string) => {
  // #1327: a user who has saved their settings goes straight to the app (no first-run guide).
  if (url === '/api/settings')
    return { settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' }, saved: true };
  if (url.startsWith('/api/stats')) return emptyStats;
  if (url.startsWith('/api/mood-stats')) return { today: '2026-10-26', weeks: [] };
  if (url.startsWith('/api/weekly-review')) return emptyReview;
  if (url.startsWith('/api/records/')) return emptyDay;
  if (url.startsWith('/api/records')) return emptyMonth;
  if (url.startsWith('/api/goals')) return emptyGoals;
  if (url.startsWith('/api/plans'))
    return { horizon: 'week', period: { start: '2026-10-25', end: '2026-10-31' }, plans: [] };
  if (url.startsWith('/api/checklist')) return emptyChecklist;
  if (url.startsWith('/api/diary')) return emptyDiary;
  if (url.startsWith('/api/project-links')) return { projects: [] };
  if (/^\/api\/mandalarts\/\d+/.test(url))
    return { mandalart: { id: 7, title: 'Plan', cells: Array(9).fill(Array(9).fill('')) } };
  if (url.startsWith('/api/mandalarts')) return { mandalarts: [] };
  return { routines: [] };
};

// /api/health answers with `body`; the routine, checklist and diary pages get empty data.
const health = (body: object, status = 200) =>
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        url === '/api/health'
          ? new Response(JSON.stringify(body), { status })
          : new Response(JSON.stringify(pageData(url)), { status: 200 }),
      ),
    ),
  );

test('opening the app lands on the Today checklist', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/today');
  expect(await screen.findByText('No routines to check')).toBeInTheDocument();
  expect(screen.queryByText(/GitHub issue/)).not.toBeInTheDocument();
  expect(
    within(screen.getByRole('navigation', { name: 'Main menu' })).queryByRole('link', {
      name: 'Dashboard',
    }),
  ).not.toBeInTheDocument();
});

test('shows the server date from /api/health', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  expect(await screen.findByText('Server connected · 2026-10-26')).toBeInTheDocument();
});

test('reports a server error as an alert', async () => {
  health({ error: 'Cannot connect to the database' }, 503);
  render(<App />);
  expect(await findLive('alert')).toHaveTextContent('Cannot connect to the database');
});

test('the server status recovers without a reload (#539)', async () => {
  health({ error: 'Cannot connect to the database' }, 503);
  render(<App />);
  expect(await findLive('alert')).toHaveTextContent('Cannot connect to the database');
  health({ today: '2026-10-26' });
  // The hook also tries again every 10 seconds; coming back online is the quick way to a new try.
  act(() => {
    window.dispatchEvent(new Event('online'));
  });
  expect(await screen.findByText('Server connected · 2026-10-26')).toBeInTheDocument();
  expect(screen.queryByText('Cannot connect to the database')).not.toBeInTheDocument();
});

test('each page has its own address and is marked in the main menu', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Daily routines' }));
  expect(window.location.pathname).toBe('/routines');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Daily routines' }),
  ).toBeInTheDocument();
  expect(within(menu).getByRole('link', { name: 'Daily routines' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  fireEvent.click(within(menu).getByRole('link', { name: 'Settings' }));
  expect(window.location.pathname).toBe('/settings');
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' })).toBeInTheDocument();
  expect(within(menu).getByRole('link', { name: 'Settings' })).toHaveAttribute(
    'aria-current',
    'page',
  );
});

test('the main menu opens the daily checklist page', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Today' }));
  expect(window.location.pathname).toBe('/today');
  expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  expect(await screen.findByText('No routines to check')).toBeInTheDocument();
  window.history.replaceState(null, '', '/');
});

test('the diary opens from the main menu and from the daily checklist page', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Today' }));
  fireEvent.click(await screen.findByRole('link', { name: "Write today's diary" }));
  expect(window.location.pathname).toBe('/diary');
  expect(await screen.findByRole('heading', { level: 1, name: 'Diary' })).toBeInTheDocument();
  expect(
    await screen.findByRole('textbox', { name: 'Looking back on the day' }),
  ).toBeInTheDocument();
  expect(within(menu).getByRole('link', { name: 'Diary' })).toHaveAttribute('aria-current', 'page');
  window.history.replaceState(null, '', '/');
});

test('the main menu lists the pages in the Do, Plan, Review order (#409)', () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  expect(
    within(menu)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual([
    'Today',
    'Diary',
    'Daily routines',
    'Weekly routines',
    '4-week routines',
    'Plans',
    '12-week routines',
    'Mandalart',
    'Records',
    'Weekly review',
    'Completion rates',
    'Level',
    'Settings',
  ]);
  // The sidebar has the three group headings (#409).
  for (const [heading, first] of [
    ['Do', 'Today'],
    ['Plan', 'Plans'],
    ['Review', 'Records'],
  ] as const) {
    const group = within(menu).getByRole('group', { name: heading });
    expect(within(group).getAllByRole('link')[0]).toHaveTextContent(first);
  }
});

test('four tabs stay at the bottom and More opens every page under Do, Plan and Review, two taps away (#409)', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const tabs = screen.getByRole('navigation', { name: 'Main tabs' });
  expect(
    within(tabs)
      .getAllByRole('link')
      .map((link) => link.textContent),
  ).toEqual(['Today', 'Weekly routines', '12-week routines', 'Records']);
  fireEvent.click(within(tabs).getByRole('button', { name: 'More' }));
  const sheet = await screen.findByRole('navigation', { name: 'All pages' });
  expect(
    within(sheet)
      .getAllByRole('heading')
      .map((heading) => heading.textContent),
  ).toEqual(['Do', 'Plan', 'Review']);
  expect(within(sheet).getAllByRole('link')).toHaveLength(13);
  fireEvent.click(within(sheet).getByRole('link', { name: 'Mandalart' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Mandalart' })).toBeInTheDocument();
  expect(screen.queryByRole('navigation', { name: 'All pages' })).not.toBeInTheDocument();
  expect(
    within(screen.getByRole('navigation', { name: 'Main tabs' })).getAllByRole('link')[0],
  ).not.toHaveAttribute('aria-current');
});

test('closing the More sheet returns the focus to More (#550)', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const more = screen.getByRole('button', { name: 'More' });
  // A real press also ends the focus guard of the page the test before this one opened (#551).
  fireEvent.pointerDown(more);
  fireEvent.click(more);
  const sheet = await screen.findByRole('dialog', { name: 'All pages' });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(more).toHaveFocus());
});

test('the main menu opens the weekly routine page', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Weekly routines' }));
  expect(window.location.pathname).toBe('/weekly');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Weekly routines' }),
  ).toBeInTheDocument();
  expect(await screen.findByText('No routines to check for this week')).toBeInTheDocument();
  window.history.replaceState(null, '', '/');
});

test('the main menu opens the four-week routine page', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: '4-week routines' }));
  expect(window.location.pathname).toBe('/four-week');
  expect(
    await screen.findByRole('heading', { level: 1, name: '4-week routines' }),
  ).toBeInTheDocument();
  expect(await screen.findByText('No routines to check for these 4 weeks')).toBeInTheDocument();
  window.history.replaceState(null, '', '/');
});

test('the Today page shows open weekly, 4-week and 12-week routines (#542)', async () => {
  const due: Record<string, { id: number; name: string; checked: boolean }> = {
    '/api/checklist?cadence=weekly': { id: 6, name: 'Clean the bath', checked: false },
    '/api/checklist?cadence=four_week': { id: 7, name: 'Wash bedding', checked: false },
    '/api/checklist?cadence=twelve_week': { id: 8, name: 'Reset goals', checked: false },
  };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url in due
              ? { ...emptyChecklist, endsSoon: true, remainingDays: 3, items: [due[url]] }
              : url === '/api/health'
                ? { today: '2026-10-26' }
                : pageData(url),
          ),
          { status: 200 },
        ),
      ),
    ),
  );
  window.history.replaceState(null, '', '/today');
  render(<App />);
  for (const { name } of Object.values(due))
    expect(await screen.findByRole('checkbox', { name })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'This week checklist' })).toBeVisible();
  window.history.replaceState(null, '', '/');
});

test('the main menu opens the twelve-week page', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: '12-week routines' }));
  expect(window.location.pathname).toBe('/twelve-week');
  expect(
    await screen.findByRole('heading', { level: 1, name: '12-week routines' }),
  ).toBeInTheDocument();
  expect(await screen.findByText('No goals yet')).toBeInTheDocument();
  window.history.replaceState(null, '', '/');
});

test('the main menu opens the Mandalart page and keeps it marked on a Mandalart', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Mandalart' }));
  expect(window.location.pathname).toBe('/mandalarts');
  expect(await screen.findByRole('heading', { level: 1, name: 'Mandalart' })).toBeInTheDocument();
  expect(await screen.findByText('No Mandalarts yet')).toBeInTheDocument();
  window.history.replaceState(null, '', '/mandalarts/7');
  window.dispatchEvent(new PopStateEvent('popstate'));
  // A full run loads many files at once, so allow more than the default second.
  expect(
    await screen.findByRole('link', { name: 'Back to the Mandalart list' }, { timeout: 5000 }),
  ).toBeInTheDocument();
  expect(within(menu).getByRole('link', { name: 'Mandalart' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  window.history.replaceState(null, '', '/');
});

test('the main menu opens the records page', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Records' }));
  expect(window.location.pathname).toBe('/records');
  expect(await screen.findByRole('heading', { level: 1, name: 'Records' })).toBeInTheDocument();
  // A phone opens a day in a sheet only when it is tapped (#411), so the month is what shows.
  expect(await screen.findByRole('region', { name: /calendar$/ })).toBeInTheDocument();
  window.history.replaceState(null, '', '/');
});

test('the main menu opens the stats page', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Completion rates' }));
  expect(window.location.pathname).toBe('/stats');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Completion rates' }),
  ).toBeInTheDocument();
  expect(await screen.findByText('No history yet')).toBeInTheDocument();
  window.history.replaceState(null, '', '/');
});

test('the main menu opens the weekly review page', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Weekly review' }));
  expect(window.location.pathname).toBe('/review');
  expect(
    await screen.findByRole('heading', { level: 1, name: 'Weekly review' }),
  ).toBeInTheDocument();
  expect(await screen.findByText('No records this week')).toBeInTheDocument();
  window.history.replaceState(null, '', '/');
});

test('an unknown address falls back to Today', async () => {
  health({ today: '2026-10-26' });
  window.history.replaceState(null, '', '/no-such-page');
  render(<App />);
  expect(await screen.findByRole('heading', { level: 1, name: 'Today' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/today');
});

test('the real page is an area a retry button can hand focus to', async () => {
  let failing = true;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === '/api/health')
        return Promise.resolve(new Response(JSON.stringify({ today: '2026-10-26' })));
      if (url.startsWith('/api/diary') && failing) {
        return Promise.resolve(
          new Response(JSON.stringify({ error: 'A server error occurred' }), { status: 500 }),
        );
      }
      return Promise.resolve(new Response(JSON.stringify(pageData(url))));
    }),
  );
  window.history.replaceState(null, '', '/diary');
  render(<App />);
  // The app's query client tries a failed load once more, after a second, before giving up.
  const retry = await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 });
  failing = false;
  retry.focus();
  fireEvent.click(retry);
  await screen.findByRole('textbox', { name: 'Looking back on the day' });
  expect(screen.getByRole('region', { name: 'Diary' })).toHaveFocus();
  window.history.replaceState(null, '', '/');
});

test('the main menu opens the Plans page with four tabs', async () => {
  health({ today: '2026-10-26' });
  render(<App />);
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Plans' }));
  expect(window.location.pathname).toBe('/plans');
  expect(await screen.findByRole('heading', { level: 1, name: 'Plans' })).toBeInTheDocument();
  expect(within(menu).getByRole('link', { name: 'Plans' })).toHaveAttribute('aria-current', 'page');
  const tabs = screen.getByRole('radiogroup', { name: 'Plan horizon' });
  expect(within(tabs).getAllByRole('radio')).toHaveLength(4);
  window.history.replaceState(null, '', '/');
});

test('each page has its own title, and a move to it focuses its heading (#551)', async () => {
  window.history.replaceState(null, '', '/today');
  health({ today: '2026-10-26' });
  render(<App />);
  const heading = (name: string) => screen.findByRole('heading', { level: 1, name });
  // The first page leaves the focus alone.
  expect(await heading('Today')).not.toHaveFocus();
  expect(document.title).toBe('Today · Plan · Practice · Routine · Feedback');
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Diary' }));
  expect(await heading('Diary')).toHaveFocus();
  expect(document.title).toBe('Diary · Plan · Practice · Routine · Feedback');
  // The Level page has a header of its own, so its main area takes the focus.
  fireEvent.click(within(menu).getByRole('link', { name: 'Level' }));
  await waitFor(() => expect(document.title).toBe('Level · Plan · Practice · Routine · Feedback'));
  expect(screen.getByRole('main')).toHaveFocus();
});

test('a page chosen in the search gets the focus, not the search button (#551)', async () => {
  window.history.replaceState(null, '', '/today');
  health({ today: '2026-10-26' });
  render(<App />);
  await screen.findByRole('heading', { level: 1, name: 'Today' });
  const search = screen.getByRole('button', { name: 'Search this app' });
  search.focus();
  fireEvent.click(search);
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'Weekly review' } });
  fireEvent.click(await within(dialog).findByRole('option', { name: /Weekly review/ }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  // Longer than the dialog takes to hand the focus back.
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(screen.getByRole('heading', { level: 1, name: 'Weekly review' })).toHaveFocus();
});
