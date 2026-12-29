import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { DailyChecklist } from './daily-checklist';
import { formatDate } from './lib/format';
import { findLive, getLive, queryLive } from './test/live';
import { must } from './test/must.js';
import { render } from './test/render';
import { unexpectedRequest } from './test/unexpected-request';

type Seed = { id: number; name: string; category: string; sortOrder?: number };

const today = '2026-10-22';
const editable = [
  '2026-10-15',
  '2026-10-16',
  '2026-10-17',
  '2026-10-18',
  '2026-10-19',
  '2026-10-20',
  '2026-10-21',
  today,
];

// A fake checklist API with state, like the server: one set of checks per date, the same date
// range rule, and 404 for a routine that is gone.
function checklistApi(seed: Seed[] = [], options: { failWrites?: string } = {}) {
  let routines = seed.map((r, i) => ({ sortOrder: i, cadence: 'daily', ...r }));
  const checks = new Set<string>();
  const writes: { method: string; path: string }[] = [];
  let serverToday = today;
  const stats = { dayStreak: { current: 3, best: 9 } };
  let failNextLoad = false;
  let heldWrite: (() => void) | null = null;
  let holdWrites = false;
  let heldLoad: (() => void) | null = null;
  let holdNextLoad = false;
  // A plain object rather than a Response: it resolves in microtasks only, so flush() is exact.
  const reply = (status: number, body: unknown) =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const { pathname } = new URL(url, 'http://localhost');
      const check = /^\/api\/routines\/(\d+)\/checks\/(\d{4}-\d{2}-\d{2})$/.exec(pathname);
      // #410 The Today streak reads the stats.
      if (method === 'GET' && pathname === '/api/stats/day-streak')
        return reply(200, { dayStreak: stats.dayStreak });
      const known =
        method === 'GET'
          ? pathname === '/api/checklist'
          : check && (method === 'PUT' || method === 'DELETE');
      if (!known) unexpectedRequest(method, url);
      if (method === 'GET') {
        if (failNextLoad) {
          failNextLoad = false;
          return reply(500, { error: 'A server error occurred' });
        }
        const date = new URL(url, 'http://localhost').searchParams.get('date') ?? serverToday;
        const index = editable.indexOf(date);
        const response = reply(200, {
          date,
          today: serverToday,
          previousDate: editable[index - 1] ?? null,
          nextDate: editable[index + 1] ?? null,
          period: { start: date, end: date },
          items: routines.map((r) => ({ ...r, checked: checks.has(`${r.id}/${date}`) })),
        });
        if (!holdNextLoad) return response;
        // The answer was read now but arrives only at releaseLoad(), as on a slow connection.
        holdNextLoad = false;
        return new Promise((resolve) => {
          heldLoad = () => resolve(response);
        });
      }
      writes.push({ method, path: url });
      if (options.failWrites) return reply(500, { error: options.failWrites });
      const id = Number(check?.[1]);
      const date = check?.[2];
      if (!routines.some((r) => r.id === id)) return reply(404, { error: 'Routine not found' });
      const commit = () => {
        if (method === 'PUT') checks.add(`${id}/${date}`);
        else checks.delete(`${id}/${date}`);
        return reply(200, { routineId: id, date, checked: method === 'PUT' });
      };
      if (!holdWrites) return commit();
      // The server has not committed until release(), as on a slow connection.
      return new Promise((resolve) => {
        heldWrite = () => resolve(commit());
      });
    }),
  );
  return {
    writes,
    archiveElsewhere: (id: number) => (routines = routines.filter((r) => r.id !== id)),
    setToday: (date: string) => (serverToday = date),
    setStreak: (current: number) => (stats.dayStreak = { current, best: 9 }),
    failNextLoad: () => (failNextLoad = true),
    holdWrites: () => (holdWrites = true),
    holdNextLoad: () => (holdNextLoad = true),
    releaseLoad: () => heldLoad?.(),
    release: () => {
      holdWrites = false;
      heldWrite?.();
    },
  };
}

// Lets a running save finish; a box ignores clicks until then.
// The query layer tells the screen about a result one timer tick after the answer arrives.
const tick = () => new Promise((resolve) => setTimeout(resolve));
const flush = () =>
  act(async () => {
    await tick();
    await tick();
  });
const box = (name: string) => screen.findByRole('checkbox', { name });
const region = (label: string) => screen.getByRole('region', { name: `${label} checklist` });

const seed = [
  { id: 1, name: 'Wake at 6', category: 'wake' },
  { id: 2, name: 'Drink water', category: 'wake' },
  { id: 3, name: 'Squats', category: 'exercise' },
];

test('shows today with routines by category, hiding empty categories', async () => {
  checklistApi(seed);
  render(<DailyChecklist />);
  await box('Wake at 6');
  expect(screen.getByRole('heading', { level: 2, name: 'Today (Oct 22, 2026)' })).toBeVisible();
  expect(within(region('Wake-up')).getAllByRole('checkbox')).toHaveLength(2);
  expect(within(region('Exercise')).getAllByRole('checkbox')).toHaveLength(1);
  expect(screen.queryByRole('region', { name: 'Diet checklist' })).not.toBeInTheDocument();
});

test('checking updates the box and progress at once and survives a reload', async () => {
  const api = checklistApi(seed);
  const { unmount } = render(<DailyChecklist />);
  expect(await box('Wake at 6')).not.toBeChecked();
  expect(screen.getByText('0/3 done overall')).toBeInTheDocument();

  fireEvent.click(await box('Wake at 6'));
  expect(await box('Wake at 6')).toBeChecked();
  expect(screen.getByText('1/3 done overall')).toBeInTheDocument();
  expect(within(region('Wake-up')).getByText('1/2')).toBeInTheDocument();
  expect(within(region('Exercise')).getByText('0/1')).toBeInTheDocument();
  await waitFor(() =>
    expect(api.writes).toEqual([{ method: 'PUT', path: `/api/routines/1/checks/${today}` }]),
  );

  unmount();
  render(<DailyChecklist />);
  expect(await box('Wake at 6')).toBeChecked();
  expect(screen.getByText('1/3 done overall')).toBeInTheDocument();
});

test('unchecking sends a delete and lowers the progress', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  fireEvent.click(await box('Squats'));
  await flush();
  fireEvent.click(await box('Squats'));
  expect(await box('Squats')).not.toBeChecked();
  expect(screen.getByText('0/3 done overall')).toBeInTheDocument();
  await flush();
  expect(api.writes.at(-1)).toEqual({
    method: 'DELETE',
    path: `/api/routines/3/checks/${today}`,
  });
});

test('a second click on a box still saving sends no second request', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  const target = await box('Wake at 6');
  fireEvent.click(target);
  fireEvent.click(target);
  await flush();
  expect(api.writes).toHaveLength(1);
  expect(target).toBeChecked();
});

test('a failed save restores the box and shows the English error', async () => {
  checklistApi(seed, { failWrites: 'A server error occurred' });
  render(<DailyChecklist />);
  fireEvent.click(await box('Wake at 6'));
  expect(await findLive('alert')).toHaveTextContent('A server error occurred');
  expect(await box('Wake at 6')).not.toBeChecked();
  expect(screen.getByText('0/3 done overall')).toBeInTheDocument();
});

test('a routine archived elsewhere shows the English 404 and leaves the list', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  await box('Drink water');
  api.archiveElsewhere(2);
  fireEvent.click(await box('Drink water'));
  expect(await findLive('alert')).toHaveTextContent('Routine not found');
  await waitFor(() =>
    expect(screen.queryByRole('checkbox', { name: 'Drink water' })).not.toBeInTheDocument(),
  );
  expect(screen.getByText('0/2 done overall')).toBeInTheDocument();
});

test('another day keeps its own checks and the date buttons stop at the range ends', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  fireEvent.click(await box('Wake at 6'));
  await waitFor(() => expect(api.writes).toHaveLength(1));
  expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled();
  expect(screen.queryByRole('button', { name: 'Go to today' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
  expect(await screen.findByRole('heading', { level: 2, name: 'Oct 21, 2026' })).toBeVisible();
  expect(await box('Wake at 6')).not.toBeChecked();
  fireEvent.click(await box('Squats'));
  await waitFor(() =>
    expect(api.writes.at(-1)).toEqual({ method: 'PUT', path: '/api/routines/3/checks/2026-10-21' }),
  );

  fireEvent.click(screen.getByRole('button', { name: 'Go to today' }));
  expect(
    await screen.findByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
  ).toBeVisible();
  expect(await box('Wake at 6')).toBeChecked();
  expect(await box('Squats')).not.toBeChecked();

  for (let step = 0; step < 7; step++) {
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    await screen.findByRole('heading', { level: 2, name: formatDate(must(editable[6 - step])) });
  }
  expect(screen.getByRole('button', { name: 'Previous day' })).toBeDisabled();
});

const showPageAgain = () =>
  act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await tick();
    await tick();
  });

test('a page shown again after midnight moves to the new day and saves there', async () => {
  const api = checklistApi(seed);
  api.setToday('2026-10-20');
  render(<DailyChecklist />);
  await screen.findByRole('heading', { level: 2, name: 'Today (Oct 20, 2026)' });

  // "Go to today" keeps following the server's today rather than the date it was pressed on.
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
  await screen.findByRole('heading', { level: 2, name: 'Oct 19, 2026' });
  fireEvent.click(screen.getByRole('button', { name: 'Go to today' }));
  await screen.findByRole('heading', { level: 2, name: 'Today (Oct 20, 2026)' });

  api.setToday(today);
  await showPageAgain();
  expect(
    screen.getByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
  ).toBeVisible();
  fireEvent.click(await box('Wake at 6'));
  await flush();
  expect(api.writes).toEqual([{ method: 'PUT', path: `/api/routines/1/checks/${today}` }]);
});

test('a load during a save does not undo the checked box, and the saved state is shown', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  const target = await box('Wake at 6');
  api.holdWrites();
  fireEvent.click(target);
  // This load reads the server before the save commits, so it still says "not checked".
  await showPageAgain();
  expect(await box('Wake at 6')).toBeChecked();
  expect(screen.getByText('1/3 done overall')).toBeInTheDocument();

  api.release();
  await flush();
  await flush();
  expect(await box('Wake at 6')).toBeChecked();
  expect(screen.getByText('1/3 done overall')).toBeInTheDocument();
  // Unchecking after the reload proves the save finished and the box accepts clicks again.
  fireEvent.click(await box('Wake at 6'));
  await flush();
  expect(api.writes.at(-1)?.method).toBe('DELETE');
});

test('a load read before the save committed is dropped even if it arrives after the save', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  const target = await box('Wake at 6');
  api.holdWrites();
  fireEvent.click(target);
  api.holdNextLoad();
  await showPageAgain();
  api.release();
  await flush();
  api.releaseLoad();
  await flush();
  await flush();
  expect(await box('Wake at 6')).toBeChecked();
  expect(screen.getByText('1/3 done overall')).toBeInTheDocument();
});

test('a load error goes away when a later load works, but a save error stays', async () => {
  const api = checklistApi(seed, {});
  render(<DailyChecklist />);
  await box('Wake at 6');
  api.failNextLoad();
  await showPageAgain();
  expect(getLive('alert')).toHaveTextContent('A server error occurred');
  await showPageAgain();
  expect(queryLive('alert')).toBeNull();

  api.archiveElsewhere(2);
  fireEvent.click(await box('Drink water'));
  await flush();
  await flush();
  expect(getLive('alert')).toHaveTextContent('Routine not found');
});

test('a failed move can be retried with the same button', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  await box('Wake at 6');
  api.failNextLoad();
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
  expect(await findLive('alert')).toHaveTextContent('A server error occurred');
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
  expect(await screen.findByRole('heading', { level: 2, name: 'Oct 21, 2026' })).toBeVisible();
  expect(queryLive('alert')).toBeNull();
});

test('a failed first load offers a retry', async () => {
  const api = checklistApi(seed);
  api.failNextLoad();
  render(<DailyChecklist />);
  expect(await findLive('alert')).toHaveTextContent('A server error occurred');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await box('Wake at 6')).toBeInTheDocument();
});

// Noon in Seoul. Only the clock and the interval are faked; flush() still uses a real timer.
const setClock = (date: string) => vi.setSystemTime(new Date(`${date}T03:00:00Z`));
const fakeClock = (date: string) => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  setClock(date);
};
const checklistLoads = () =>
  vi.mocked(fetch).mock.calls.filter(([url]) => String(url).startsWith('/api/checklist')).length;

test('the first check after midnight is not saved to yesterday and the next goes to today', async () => {
  fakeClock('2026-10-21');
  const api = checklistApi(seed);
  api.setToday('2026-10-21');
  render(<DailyChecklist />);
  await screen.findByRole('heading', { level: 2, name: 'Today (Oct 21, 2026)' });

  setClock('2026-10-22');
  api.setToday('2026-10-22');
  fireEvent.click(await box('Wake at 6'));
  await flush();
  expect(api.writes).toEqual([]);
  expect(getLive('status')).toHaveTextContent('The date changed and a new period was loaded');
  expect(screen.getByRole('heading', { level: 2, name: 'Today (Oct 22, 2026)' })).toBeVisible();
  expect(await box('Wake at 6')).not.toBeChecked();

  fireEvent.click(await box('Wake at 6'));
  await flush();
  expect(api.writes).toEqual([{ method: 'PUT', path: '/api/routines/1/checks/2026-10-22' }]);
});

test('an open window moves to the new day by itself, without requests before that', async () => {
  fakeClock('2026-10-21');
  const api = checklistApi(seed);
  api.setToday('2026-10-21');
  render(<DailyChecklist />);
  await screen.findByRole('heading', { level: 2, name: 'Today (Oct 21, 2026)' });

  const before = checklistLoads();
  await act(async () => {
    vi.advanceTimersByTime(5 * 60_000);
    await Promise.resolve();
  });
  expect(checklistLoads()).toBe(before);

  setClock('2026-10-22');
  api.setToday('2026-10-22');
  await act(async () => {
    vi.advanceTimersByTime(60_000);
    await tick();
    await tick();
  });
  expect(screen.getByRole('heading', { level: 2, name: 'Today (Oct 22, 2026)' })).toBeVisible();
});

test('focusing the window moves to the new day', async () => {
  fakeClock('2026-10-21');
  const api = checklistApi(seed);
  api.setToday('2026-10-21');
  render(<DailyChecklist />);
  await screen.findByRole('heading', { level: 2, name: 'Today (Oct 21, 2026)' });

  setClock('2026-10-22');
  api.setToday('2026-10-22');
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
    await tick();
    await tick();
  });
  expect(screen.getByRole('heading', { level: 2, name: 'Today (Oct 22, 2026)' })).toBeVisible();
});

const nextCheck = () =>
  act(async () => {
    vi.advanceTimersByTime(60_000);
    await tick();
    await tick();
  });

test('a failed reload after midnight is tried again at the next check', async () => {
  fakeClock('2026-10-21');
  const api = checklistApi(seed);
  api.setToday('2026-10-21');
  render(<DailyChecklist />);
  await screen.findByRole('heading', { level: 2, name: 'Today (Oct 21, 2026)' });

  setClock('2026-10-22');
  api.setToday('2026-10-22');
  api.failNextLoad();
  await nextCheck();
  expect(getLive('alert')).toHaveTextContent('A server error occurred');
  await nextCheck();
  expect(screen.getByRole('heading', { level: 2, name: 'Today (Oct 22, 2026)' })).toBeVisible();
  expect(queryLive('alert')).toBeNull();
});

test('a day that left the editable range is not asked for again every minute', async () => {
  fakeClock('2026-10-22');
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  await box('Wake at 6');
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
  await screen.findByRole('heading', { level: 2, name: 'Oct 21, 2026' });

  const working = vi.mocked(fetch).getMockImplementation()!;
  const rejected = vi.fn((url: string, init?: RequestInit) =>
    String(url).startsWith('/api/checklist')
      ? Promise.resolve({
          ok: false,
          status: 400,
          json: () =>
            Promise.resolve({ error: 'You can only check today and the 7 days before it' }),
        })
      : working(url, init),
  );
  vi.stubGlobal('fetch', rejected);
  setClock('2026-10-23');
  await nextCheck();
  expect(getLive('alert')).toHaveTextContent('You can only check today and the 7 days before it');
  expect(rejected).toHaveBeenCalledTimes(1);
  await nextCheck();
  await nextCheck();
  expect(rejected).toHaveBeenCalledTimes(1);
  expect(api.writes).toEqual([]);
});

test('after a failed reload a refused click still explains itself', async () => {
  fakeClock('2026-10-21');
  const api = checklistApi(seed);
  api.setToday('2026-10-21');
  render(<DailyChecklist />);
  await box('Wake at 6');

  setClock('2026-10-22');
  api.setToday('2026-10-22');
  api.failNextLoad();
  await nextCheck();
  fireEvent.click(await box('Wake at 6'));
  await flush();
  expect(api.writes).toEqual([]);
  expect(screen.getByRole('heading', { level: 2, name: 'Today (Oct 22, 2026)' })).toBeVisible();
  expect(getLive('status')).toHaveTextContent('The date changed and a new period was loaded');
});

test('a chosen past day can still be checked after midnight', async () => {
  fakeClock('2026-10-21');
  const api = checklistApi(seed);
  api.setToday('2026-10-21');
  render(<DailyChecklist />);
  await box('Wake at 6');
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
  await screen.findByRole('heading', { level: 2, name: 'Oct 20, 2026' });

  setClock('2026-10-22');
  fireEvent.click(await box('Wake at 6'));
  await flush();
  expect(api.writes).toEqual([{ method: 'PUT', path: '/api/routines/1/checks/2026-10-20' }]);
});

test('with no routines it points to the routine page instead of an empty grid', async () => {
  checklistApi();
  render(<DailyChecklist />);
  expect(await screen.findByText('No routines to check')).toBeInTheDocument();
  expect(screen.getByText('0/0 done overall')).toBeInTheDocument();
});

test('a failed load shows the English error', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.reject(new Error('offline'))),
  );
  render(<DailyChecklist />);
  expect(await findLive('alert')).toHaveTextContent('Cannot reach the server');
});

const heading = (name: string) => screen.getByRole('heading', { level: 2, name });
const pressDate = (name: string) => {
  const control = screen.getByRole('button', { name });
  control.focus();
  fireEvent.click(control);
};

test('moving to another day puts focus on its date, also where the buttons run out', async () => {
  checklistApi(seed);
  render(<DailyChecklist />);
  await box('Wake at 6');
  pressDate('Previous day');
  await flush();
  expect(heading('Oct 21, 2026')).toHaveFocus();

  pressDate('Go to today');
  await flush();
  expect(heading('Today (Oct 22, 2026)')).toHaveFocus();

  for (const day of editable.slice(0, -1).reverse()) {
    pressDate('Previous day');
    await flush();
    expect(heading(formatDate(day))).toHaveFocus();
  }
  expect(screen.getByRole('button', { name: 'Previous day' })).toBeDisabled();
});

test('a day that fails to load leaves focus where it was', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  await box('Wake at 6');
  api.failNextLoad();
  pressDate('Previous day');
  await flush();
  expect(screen.getByRole('button', { name: 'Previous day' })).toHaveFocus();
});

test('a slow day does not take focus back once the user has moved on', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  const first = await box('Wake at 6');
  api.holdNextLoad();
  pressDate('Previous day');
  await flush();
  first.focus();
  api.releaseLoad();
  await flush();
  expect(heading('Oct 21, 2026')).toBeVisible();
  expect(await box('Wake at 6')).toHaveFocus();
});

test('midnight changes the day without moving focus', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  (await box('Wake at 6')).focus();
  api.setToday('2026-10-21');
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  expect(heading('Today (Oct 21, 2026)')).toBeVisible();
  expect(await box('Wake at 6')).toHaveFocus();
});

test('after a retry succeeds, focus is on the page rather than lost', async () => {
  const api = checklistApi(seed);
  api.failNextLoad();
  render(
    <section aria-labelledby="page">
      <h1 id="page">Today</h1>
      <DailyChecklist />
    </section>,
  );
  const retry = await screen.findByRole('button', { name: 'Try again' });
  retry.focus();
  fireEvent.click(retry);
  await box('Wake at 6');
  expect(screen.getByRole('region', { name: 'Today' })).toHaveFocus();
});

test('the streak of full days shows beside the date and follows the last check without a reload (#410)', async () => {
  const api = checklistApi(seed);
  render(<DailyChecklist />);
  expect(await screen.findByText('3 days streak')).toBeInTheDocument();
  expect(screen.getByText('Best 9')).toBeInTheDocument();
  expect(screen.queryByText('All done')).not.toBeInTheDocument();
  fireEvent.click(await box('Wake at 6'));
  fireEvent.click(await box('Drink water'));
  await flush();
  expect(screen.queryByText('All done')).not.toBeInTheDocument();
  // The server counts today once the last routine is done.
  api.setStreak(4);
  fireEvent.click(await box('Squats'));
  expect(await screen.findByText('4 days streak')).toBeInTheDocument();
  expect(await screen.findByText('All done')).toBeInTheDocument();
  expect(await screen.findByText('All routines for this day are done.')).toBeInTheDocument();
  // Unchecking one takes the stamp back.
  fireEvent.click(await box('Squats'));
  await waitFor(() => expect(screen.queryByText('All done')).not.toBeInTheDocument());
});

test('a checked routine is crossed out and an open one is not (#410)', async () => {
  checklistApi(seed);
  render(<DailyChecklist />);
  fireEvent.click(await box('Wake at 6'));
  await waitFor(() => expect(screen.getByText('Wake at 6')).toHaveClass('line-through'));
  expect(screen.getByText('Drink water')).not.toHaveClass('line-through');
});
