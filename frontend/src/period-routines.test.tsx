import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';

import { FourWeekRoutines, WeeklyRoutines } from './period-routines';
import { queryLive } from './test/live';
import { must } from './test/must.js';
import { render } from './test/render';

type Seed = { id: number; name: string };

// A fixed device clock for every test: the last second of 2026-10-22 in Seoul, the date the fake
// server calls today, so a run near midnight cannot hit the "date changed" branch. Only the clock
// and the interval are faked; flush() still uses a real timer. fakeClock() below moves it.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(new Date('2026-10-22T14:59:59Z'));
});

// Sunday of the date's week, as backend/src/periods.ts counts it.
function weekStart(date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - day.getUTCDay());
  return day.toISOString().slice(0, 10);
}
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);

// A fake API with state, like the server: one check per routine per week, and 404 for a routine
// that is gone. A plain object rather than a Response resolves in microtasks only.
function weeklyApi(seed: Seed[] = []) {
  let routines = seed.map((r, i) => ({ ...r, cadence: 'weekly', category: null, sortOrder: i }));
  let nextId = 100;
  let today = '2026-10-22';
  let failChecklistLoads = 0;
  let failListLoads = 0;
  const checks = new Set<string>();
  const writes: { method: string; path: string; body?: unknown | undefined }[] = [];
  const reply = (status: number, body: unknown) =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/project-links') return reply(200, { projects: [] });
      const method = init?.method ?? 'GET';
      const path = must(url.split('?')[0]);
      const serverError = () => reply(500, { error: 'A server error occurred' });
      if (method === 'GET' && path === '/api/routines') {
        if (failListLoads > 0) {
          failListLoads -= 1;
          return serverError();
        }
        return reply(200, { routines });
      }
      if (method === 'GET') {
        if (failChecklistLoads > 0) {
          failChecklistLoads -= 1;
          return serverError();
        }
        const date = new URL(url, 'http://localhost').searchParams.get('date') ?? today;
        const start = weekStart(date);
        return reply(200, {
          date,
          today,
          previousDate: addDays(date, -1),
          nextDate: null,
          period: { start, end: addDays(start, 6) },
          items: routines.map((r) => ({ ...r, checked: checks.has(`${r.id}/${start}`) })),
        });
      }
      const body = init?.body
        ? (JSON.parse(String(init.body)) as Record<string, string>)
        : undefined;
      const field = (key: string) => must(body?.[key], `the ${key} field of the body`);
      writes.push({ method, path, body });
      if (method === 'POST' && path === '/api/routines') {
        const routine = {
          id: nextId++,
          name: field('name'),
          cadence: 'weekly',
          category: null,
          sortOrder: routines.length,
        };
        routines = [...routines, routine];
        return reply(201, { routine });
      }
      const [, , , rawId, action, date] = path.split('/');
      const id = Number(rawId);
      const found = routines.find((r) => r.id === id);
      if (!found) return reply(404, { error: 'Routine not found' });
      if (action === 'checks') {
        const key = `${id}/${weekStart(must(date))}`;
        if (method === 'PUT') checks.add(key);
        else checks.delete(key);
        return reply(200, {});
      }
      if (action === 'archive') routines = routines.filter((r) => r !== found);
      if (action === 'move') {
        const sorted = [...routines].sort((a, b) => a.sortOrder - b.sortOrder);
        const other = sorted[sorted.indexOf(found) + (body?.['direction'] === 'up' ? -1 : 1)];
        if (other) [found.sortOrder, other.sortOrder] = [other.sortOrder, found.sortOrder];
        routines = [...routines].sort((a, b) => a.sortOrder - b.sortOrder);
      }
      if (method === 'PATCH') found.name = field('name');
      return reply(200, {});
    }),
  );
  return {
    writes,
    checks,
    setToday: (date: string) => (today = date),
    failChecklistLoads: (count: number) => (failChecklistLoads = count),
    failListLoads: (count: number) => (failListLoads = count),
    addElsewhere: (name: string) => {
      routines = [
        ...routines,
        {
          id: nextId++,
          name,
          cadence: 'weekly',
          category: null,
          sortOrder: routines.length,
        },
      ];
    },
    archiveElsewhere: (id: number) => (routines = routines.filter((r) => r.id !== id)),
  };
}

// The query layer tells the screen about a result one timer tick after the answer arrives.
const tick = () => new Promise((resolve) => setTimeout(resolve));
const flush = () =>
  act(async () => {
    await tick();
    await tick();
  });
const box = (name: string) => screen.findByRole('checkbox', { name });
const thisWeek = () => screen.getByRole('region', { name: 'This week checklist' });
const seed = [
  { id: 1, name: 'Write a book report' },
  { id: 2, name: 'Clean' },
  { id: 3, name: 'Update the budget' },
];

// The four-week page shares the weekly page's code, so only what differs is checked here.
function fourWeekApi(remainingDays: number, today = '2026-10-22') {
  const writes: { method: string; path: string; body?: unknown | undefined }[] = [];
  const routines = [
    { id: 1, name: 'Wash bedding', cadence: 'four_week', category: null, sortOrder: 0 },
  ];
  const reply = (body: unknown) =>
    Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        writes.push({
          method,
          path: url,
          body: init?.body ? JSON.parse(String(init.body)) : undefined,
        });
        return reply({});
      }
      if (url.startsWith('/api/routines')) return reply({ url, routines });
      return reply({
        date: today,
        today,
        previousDate: addDays(today, -1),
        nextDate: null,
        period: { start: '2026-10-18', end: '2026-11-14' },
        remainingDays,
        endsSoon: false,
        items: routines.map((r) => ({ ...r, checked: false })),
      });
    }),
  );
  return writes;
}

test('the four-week page shows its period and the days left', async () => {
  fourWeekApi(23);
  render(<FourWeekRoutines />);
  await box('Wash bedding');
  expect(
    screen.getByRole('heading', {
      level: 2,
      name: 'These 4 weeks (Oct 18, 2026 – Nov 14, 2026)',
    }),
  ).toBeVisible();
  expect(screen.getByText('23 days left')).toBeInTheDocument();
  expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(
    expect.arrayContaining(['/api/routines?cadence=four_week', '/api/checklist?cadence=four_week']),
  );
});

test('the last day of a four-week period says so', async () => {
  fourWeekApi(0);
  render(<FourWeekRoutines />);
  expect(await screen.findByText('Today is the last day')).toBeInTheDocument();
});

test('a four-week routine is added with its cadence and checked under the date', async () => {
  const writes = fourWeekApi(23);
  render(<FourWeekRoutines />);
  const input = await screen.findByRole('textbox', { name: 'New 4-week routine name' });
  fireEvent.change(input, { target: { value: 'Deep clean' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await flush();
  expect(writes.at(-1)).toEqual({
    method: 'POST',
    path: '/api/routines',
    body: { name: 'Deep clean', cadence: 'four_week' },
  });
  fireEvent.click(await box('Wash bedding'));
  await flush();
  expect(writes.at(-1)).toEqual({
    method: 'PUT',
    path: '/api/routines/1/checks/2026-10-22',
    body: undefined,
  });
});

test('the weekly page does not show days left', async () => {
  weeklyApi(seed);
  render(<WeeklyRoutines />);
  await box('Clean');
  expect(screen.queryByText(/left|last day/)).not.toBeInTheDocument();
});

// Noon in Seoul. Only the clock and the interval are faked; flush() still uses a real timer.
const setClock = (date: string) => vi.setSystemTime(new Date(`${date}T03:00:00Z`));
const fakeClock = (date: string) => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  setClock(date);
};

test('the first check after the week changes goes to the new week', async () => {
  fakeClock('2026-10-24');
  const api = weeklyApi(seed);
  api.setToday('2026-10-24');
  render(<WeeklyRoutines />);
  await screen.findByRole('heading', {
    level: 2,
    name: 'This week (Oct 18, 2026 – Oct 24, 2026)',
  });

  setClock('2026-10-25');
  api.setToday('2026-10-25');
  fireEvent.click(await box('Clean'));
  await flush();
  expect(api.checks).toEqual(new Set());
  expect(
    screen.getByRole('heading', {
      level: 2,
      name: 'This week (Oct 25, 2026 – Oct 31, 2026)',
    }),
  ).toBeVisible();
  expect(screen.getByText(/The date changed and a new period was loaded/)).toBeInTheDocument();

  fireEvent.click(await box('Clean'));
  await flush();
  expect(api.checks).toEqual(new Set(['2/2026-10-25']));
});

test('a device clock ahead of the server still reaches the new week', async () => {
  fakeClock('2026-10-24');
  const api = weeklyApi(seed);
  api.setToday('2026-10-24');
  render(<WeeklyRoutines />);
  await box('Clean');
  const nextCheck = () =>
    act(async () => {
      vi.advanceTimersByTime(60_000);
      await tick();
      await tick();
    });

  // The device reaches Sunday first; the server still answers with last week.
  setClock('2026-10-25');
  await nextCheck();
  expect(
    screen.getByRole('heading', {
      level: 2,
      name: 'This week (Oct 18, 2026 – Oct 24, 2026)',
    }),
  ).toBeVisible();

  // Then the server reaches Sunday too.
  api.setToday('2026-10-25');
  await nextCheck();
  expect(
    screen.getByRole('heading', {
      level: 2,
      name: 'This week (Oct 25, 2026 – Oct 31, 2026)',
    }),
  ).toBeVisible();
  fireEvent.click(await box('Clean'));
  await flush();
  expect(api.checks).toEqual(new Set(['2/2026-10-25']));
});

test('a day change inside the same week saves at once', async () => {
  fakeClock('2026-10-22');
  const api = weeklyApi(seed);
  render(<WeeklyRoutines />);
  await box('Clean');

  setClock('2026-10-23');
  api.setToday('2026-10-23');
  fireEvent.click(await box('Clean'));
  await flush();
  expect(api.checks).toEqual(new Set(['2/2026-10-18']));
  expect(screen.queryByText(/The date changed/)).not.toBeInTheDocument();
});

test('the first check after a four-week period ends is not saved to it', async () => {
  fakeClock('2026-11-15');
  const writes = fourWeekApi(0);
  render(<FourWeekRoutines />);
  await box('Wash bedding');
  // The fake period ended on 2026-11-14, before this device's date, but this load was on 11-15:
  // the screen is what was loaded today, so the check is saved.
  fireEvent.click(await box('Wash bedding'));
  await flush();
  expect(writes).toHaveLength(1);

  setClock('2026-11-16');
  fireEvent.click(await box('Wash bedding'));
  await flush();
  expect(writes).toHaveLength(1);
  expect(screen.getByText(/The date changed and a new period was loaded/)).toBeInTheDocument();
});

test('shows this week from Sunday to Saturday with its progress', async () => {
  weeklyApi(seed);
  render(<WeeklyRoutines />);
  await box('Write a book report');
  expect(
    screen.getByRole('heading', {
      level: 2,
      name: 'This week (Oct 18, 2026 – Oct 24, 2026)',
    }),
  ).toBeVisible();
  expect(within(thisWeek()).getByText('0/3')).toBeInTheDocument();
});

test('checking saves under the date and survives a reload', async () => {
  const api = weeklyApi(seed);
  const { unmount } = render(<WeeklyRoutines />);
  fireEvent.click(await box('Clean'));
  expect(await box('Clean')).toBeChecked();
  expect(within(thisWeek()).getByText('1/3')).toBeInTheDocument();
  await flush();
  expect(api.writes).toEqual([
    { method: 'PUT', path: '/api/routines/2/checks/2026-10-22', body: undefined },
  ]);

  unmount();
  render(<WeeklyRoutines />);
  expect(await box('Clean')).toBeChecked();
});

test('a later day of the same week stays checked and a new week starts empty', async () => {
  const api = weeklyApi(seed);
  render(<WeeklyRoutines />);
  fireEvent.click(await box('Clean'));
  await flush();

  const showPageAgain = async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
  };
  api.setToday('2026-10-24');
  await act(showPageAgain);
  expect(await box('Clean')).toBeChecked();

  api.setToday('2026-10-25');
  await act(showPageAgain);
  expect(
    screen.getByRole('heading', {
      level: 2,
      name: 'This week (Oct 25, 2026 – Oct 31, 2026)',
    }),
  ).toBeVisible();
  expect(await box('Clean')).not.toBeChecked();
  // Last week's record stays.
  expect(api.checks).toEqual(new Set(['2/2026-10-18']));
});

test('adding a routine sends no category and it appears in both lists', async () => {
  const api = weeklyApi();
  render(<WeeklyRoutines />);
  expect(await screen.findByText('No routines to check for this week')).toBeInTheDocument();
  const input = screen.getByRole('textbox', { name: 'New weekly routine name' });
  fireEvent.change(input, { target: { value: ' Write a book report ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(await box('Write a book report')).not.toBeChecked();
  expect(api.writes).toEqual([
    {
      method: 'POST',
      path: '/api/routines',
      body: { name: 'Write a book report', cadence: 'weekly' },
    },
  ]);
  const manage = screen.getByRole('region', { name: 'Manage weekly routines' });
  expect(within(manage).getByText('Write a book report')).toBeInTheDocument();
  expect(within(manage).getByRole('textbox', { name: 'New weekly routine name' })).toHaveValue('');
});

test('archiving removes it from the checklist too', async () => {
  const api = weeklyApi(seed);
  render(<WeeklyRoutines />);
  await box('Clean');
  fireEvent.click(await screen.findByRole('button', { name: 'Archive Clean' }));
  expect(screen.getByRole('checkbox', { name: 'Clean' })).toBeInTheDocument();
  await flush();
  expect(api.writes.at(-1)?.path).toBe('/api/routines/2/archive');
  expect(screen.queryByRole('checkbox', { name: 'Clean' })).not.toBeInTheDocument();
  expect(within(thisWeek()).getByText('0/2')).toBeInTheDocument();
});

const manage = () => screen.getByRole('region', { name: 'Manage weekly routines' });
const checklistNames = () =>
  within(thisWeek())
    .getAllByRole('checkbox')
    .map((checkbox) => must((checkbox as HTMLInputElement).labels?.[0]).textContent);

test('renaming and reordering show in the checklist too', async () => {
  const api = weeklyApi(seed);
  render(<WeeklyRoutines />);
  await box('Clean');
  fireEvent.click(screen.getByRole('button', { name: 'Move Clean up' }));
  await flush();
  expect(api.writes.at(-1)).toEqual({
    method: 'POST',
    path: '/api/routines/2/move',
    body: { direction: 'up' },
  });
  expect(checklistNames()).toEqual(['Clean', 'Write a book report', 'Update the budget']);

  fireEvent.click(screen.getByRole('button', { name: 'Rename Clean' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'New name for Clean' }), {
    target: { value: 'Deep clean' },
  });
  fireEvent.click(within(manage()).getByRole('button', { name: 'Save' }));
  await flush();
  expect(checklistNames()).toEqual(['Deep clean', 'Write a book report', 'Update the budget']);
});

test('a page shown again picks up routines added elsewhere in both lists', async () => {
  const api = weeklyApi(seed);
  render(<WeeklyRoutines />);
  await box('Clean');
  api.addElsewhere('Tidy the budget');
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
  });
  expect(await box('Tidy the budget')).toBeInTheDocument();
  expect(within(manage()).getByText('Tidy the budget')).toBeInTheDocument();
});

test('a reload that fails after the first load offers a retry', async () => {
  const api = weeklyApi();
  render(<WeeklyRoutines />);
  await screen.findByText('No routines to check for this week');
  api.failChecklistLoads(1);
  fireEvent.change(screen.getByRole('textbox', { name: 'New weekly routine name' }), {
    target: { value: 'Clean' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await flush();
  expect(screen.queryByRole('checkbox', { name: 'Clean' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await box('Clean')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
});

test('a failed list load offers its own retry instead of claiming the list is empty', async () => {
  const api = weeklyApi(seed);
  api.failListLoads(1);
  render(<WeeklyRoutines />);
  await flush();
  expect(within(manage()).queryByText('No routines yet')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reload the list' }));
  await flush();
  expect(screen.getByRole('button', { name: 'Archive Clean' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Reload the list' })).not.toBeInTheDocument();
  expect(queryLive('alert', manage())).toBeNull();
});

test('a list reload that fails with routines on screen offers a retry', async () => {
  const api = weeklyApi(seed);
  render(<WeeklyRoutines />);
  await box('Clean');
  api.failListLoads(1);
  fireEvent.change(screen.getByRole('textbox', { name: 'New weekly routine name' }), {
    target: { value: 'Tidy the budget' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  await flush();
  expect(within(manage()).queryByText('Tidy the budget')).not.toBeInTheDocument();
  expect(within(manage()).getByText('Clean')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Reload the list' }));
  await flush();
  expect(within(manage()).getByText('Tidy the budget')).toBeInTheDocument();
  expect(api.writes.filter((write) => write.path === '/api/routines')).toHaveLength(1);
});

test('a routine archived elsewhere shows the English 404 and leaves the checklist', async () => {
  const api = weeklyApi(seed);
  render(<WeeklyRoutines />);
  await box('Clean');
  api.archiveElsewhere(2);
  fireEvent.click(await box('Clean'));
  await flush();
  expect(screen.getAllByRole('alert').map((n) => n.textContent)).toContain('Routine not found');
  expect(screen.queryByRole('checkbox', { name: 'Clean' })).not.toBeInTheDocument();
  // The routine list reloads as well, so it no longer offers buttons that would fail again.
  expect(screen.queryByRole('button', { name: 'Archive Clean' })).not.toBeInTheDocument();
});

test('a failed checklist load offers a retry and the routine list still works', async () => {
  let failing = true;
  weeklyApi(seed);
  const working = vi.mocked(fetch);
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (failing && url.startsWith('/api/checklist')) {
        failing = false;
        return Promise.resolve({
          ok: false,
          status: 500,
          json: () => Promise.resolve({ error: 'A server error occurred' }),
        });
      }
      return working(url, init);
    }),
  );
  render(<WeeklyRoutines />);
  await flush();
  expect(screen.getAllByRole('alert').map((n) => n.textContent)).toContain(
    'A server error occurred',
  );
  expect(screen.getByRole('button', { name: 'Archive Clean' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await box('Clean')).toBeInTheDocument();
});

// #544 The week before can be opened while its last day is one of the seven days before today.
test("last week's routine can be checked on the first day of a new week", async () => {
  fakeClock('2026-10-25');
  const api = weeklyApi(seed);
  api.setToday('2026-10-25');
  render(<WeeklyRoutines />);
  await box('Clean');
  expect(screen.queryByRole('button', { name: 'Go to this week' })).not.toBeInTheDocument();

  const previous = screen.getByRole('button', { name: 'Previous period' });
  previous.focus();
  fireEvent.click(previous);
  const heading = await screen.findByRole('heading', {
    level: 2,
    name: 'Last week (Oct 18, 2026 – Oct 24, 2026)',
  });
  await waitFor(() => expect(heading).toHaveFocus());
  // Two weeks back is outside the days the server takes.
  expect(screen.getByRole('button', { name: 'Previous period' })).toBeDisabled();
  expect(screen.getByRole('region', { name: 'Last week checklist' })).toBeInTheDocument();
  fireEvent.click(await box('Clean'));
  await flush();
  expect(api.checks).toEqual(new Set(['2/2026-10-18']));

  fireEvent.click(screen.getByRole('button', { name: 'Go to this week' }));
  await screen.findByRole('heading', {
    level: 2,
    name: 'This week (Oct 25, 2026 – Oct 31, 2026)',
  });
  expect(await box('Clean')).not.toBeChecked();
});

test('a four-week period that began over a week ago has no previous period to open', async () => {
  vi.setSystemTime(new Date('2026-10-26T03:00:00Z'));
  fourWeekApi(19, '2026-10-26');
  render(<FourWeekRoutines />);
  await box('Wash bedding');
  expect(screen.getByRole('button', { name: 'Previous period' })).toBeDisabled();
});

test('a times-per-week check can be recorded for another day of the week', async () => {
  const today = '2026-10-22';
  const days = new Set(['2026-10-19']);
  const loads: string[] = [];
  const reply = (body: unknown) =>
    Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const { pathname, searchParams } = new URL(url, 'http://localhost');
      if (init?.method === 'PUT') {
        days.add(must(pathname.split('/').at(-1)));
        return reply({});
      }
      if (pathname === '/api/routines') return reply({ routines: [] });
      if (pathname === '/api/project-links') return reply({ projects: [] });
      const date = searchParams.get('date') ?? today;
      loads.push(date);
      const start = weekStart(date);
      const inWeek = [...days].filter((day) => weekStart(day) === start);
      return reply({
        date,
        today,
        previousDate: addDays(date, -1),
        nextDate: null,
        period: { start, end: addDays(start, 6) },
        items: [
          {
            id: 9,
            name: 'Run',
            cadence: 'weekly',
            category: null,
            sortOrder: 0,
            timesPerWeek: 3,
            weekChecks: inWeek.length,
            checked: days.has(date),
          },
        ],
      });
    }),
  );
  render(<WeeklyRoutines />);
  const day = await screen.findByRole('combobox', { name: 'Day to check' });
  expect(
    within(day)
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['Sun, Oct 18', 'Mon, Oct 19', 'Tue, Oct 20', 'Wed, Oct 21', 'Today (Thu, Oct 22)']);
  fireEvent.change(day, { target: { value: '2026-10-21' } });
  await waitFor(() => expect(day).toHaveValue('2026-10-21'));
  fireEvent.click(screen.getByRole('checkbox', { name: /Run/ }));
  await flush();
  expect([...days]).toEqual(['2026-10-19', '2026-10-21']);
  expect(screen.getByText('2/3 this week')).toBeInTheDocument();

  // In the week before, the days end on Saturday and the count is that week's.
  fireEvent.click(screen.getByRole('button', { name: 'Previous period' }));
  expect(await screen.findByText('0/3 last week')).toBeInTheDocument();
  expect(loads.at(-1)).toBe('2026-10-17');
  expect(
    within(screen.getByRole('combobox', { name: 'Day to check' }))
      .getAllByRole('option')
      .map((option) => option.textContent),
  ).toEqual(['Thu, Oct 15', 'Fri, Oct 16', 'Sat, Oct 17']);
});
