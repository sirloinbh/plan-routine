import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, expect, test, vi } from 'vitest';

import { Toaster } from './components/ui/sonner';
import { WeeklyRoutines } from './period-routines';
import { groupByCategory } from './routine-groups';
import { DailyRoutines, type Routine } from './routines';
import { findLive, getLive } from './test/live';
import { must } from './test/must.js';
import { render } from './test/render';
import { unexpectedRequest } from './test/unexpected-request';

type Seed = {
  id: number;
  name: string;
  category: string | null;
  cadence?: string;
  weekdays?: number[] | null;
  unit?: string | null;
};

// A fake routine API with state, like the server: add, move, rename, archive, and 404 for
// a routine that is gone. Moved here from backend/test/app-ui.test.ts (#27).
function routineApi(seed: Seed[] = []) {
  let routines: Routine[] = seed.map((r, i) => ({ cadence: 'daily', ...r, sortOrder: i + 1 }));
  let nextId = 100;
  // Archived routines, so a restore (#413) can bring one back at the end of its group.
  let archived: Routine[] = [];
  const writes: { method: string; path: string; body?: unknown }[] = [];
  const reply = (status: number, body: unknown) =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));
  const notFound = () => reply(404, { error: 'Routine not found' });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = new URL(url, 'http://localhost').pathname;
      if (method === 'GET') {
        if (path === '/api/routines')
          return reply(200, { routines: url.includes('archived=true') ? archived : routines });
        if (path === '/api/project-links') return reply(200, { projects: [] });
        // The weekly page also loads its checklist; an empty one is enough here.
        if (path === '/api/checklist')
          return reply(200, {
            date: '2026-10-22',
            today: '2026-10-22',
            previousDate: null,
            nextDate: null,
            period: { start: '2026-10-18', end: '2026-10-24' },
            remainingDays: 2,
            endsSoon: true,
            items: [],
          });
        return unexpectedRequest(method, url);
      }
      const knownWrite =
        (method === 'POST' && /^\/api\/routines(\/\d+\/(move|archive|restore))?$/.test(path)) ||
        (method === 'PATCH' && /^\/api\/routines\/\d+$/.test(path)) ||
        (method === 'PUT' && /^\/api\/routines\/\d+\/(amount|schedule)$/.test(path));
      if (!knownWrite) return unexpectedRequest(method, url);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      writes.push({ method, path, body });
      const id = Number(path.split('/')[3]);
      const found = routines.find((r) => r.id === id);
      if (method === 'POST' && path === '/api/routines') {
        if (body.name === 'Duplicate')
          return reply(409, { error: 'This item is already registered' });
        const sortOrder = routines.filter((r) => r.category === body.category).length + 1;
        routines = [...routines, { ...body, id: nextId++, sortOrder }];
        return reply(201, {});
      }
      if (path.endsWith('/restore')) {
        const back = archived.find((r) => r.id === id);
        if (!back || back.name === 'Restore fails') return notFound();
        archived = archived.filter((r) => r !== back);
        back.sortOrder = Math.max(0, ...routines.map((r) => r.sortOrder)) + 1;
        routines = [...routines, back];
        return reply(200, {});
      }
      if (!found) return notFound();
      if (path.endsWith('/schedule')) {
        found.weekdays = body.weekdays ?? null;
        found.timesPerWeek = body.timesPerWeek ?? null;
        return reply(200, {});
      }
      if (path.endsWith('/amount')) {
        found.unit = body.unit;
        found.targetAmount = body.targetAmount;
        return reply(200, {});
      }
      if (path.endsWith('/move')) {
        if (found.name === 'Move fails') return reply(500, { error: 'A server error occurred' });
        const group = routines
          .filter((r) => r.category === found.category)
          .sort((a, b) => a.sortOrder - b.sortOrder);
        if (typeof body.position === 'number') {
          // #413 To a place in one step, then the group is numbered again.
          const ordered = group.filter((r) => r !== found);
          ordered.splice(Math.min(body.position, ordered.length), 0, found);
          ordered.forEach((r, place) => (r.sortOrder = place));
          return reply(200, {});
        }
        const other = group[group.indexOf(found) + (body.direction === 'up' ? -1 : 1)];
        if (other) [found.sortOrder, other.sortOrder] = [other.sortOrder, found.sortOrder];
        return reply(200, {});
      }
      if (path.endsWith('/archive')) {
        if (found.name === 'Archive fails') return reply(500, { error: 'A server error occurred' });
        routines = routines.filter((r) => r !== found);
        archived = [...archived, found];
        return reply(200, {});
      }
      if (body.name === 'Duplicate')
        return reply(409, { error: 'This item is already registered' });
      if (body.name === 'Fail') return reply(500, { error: 'A server error occurred' });
      found.name = body.name;
      if (body.category && body.category !== found.category) {
        found.category = body.category;
        found.sortOrder = Math.max(0, ...routines.map((r) => r.sortOrder)) + 1;
      }
      return reply(200, {});
    }),
  );
  return {
    writes,
    archiveElsewhere: (id: number) => (routines = routines.filter((r) => r.id !== id)),
    recategoriseElsewhere: (id: number, category: string) =>
      (routines = routines.map((r) => (r.id === id ? { ...r, category } : r))),
  };
}

// The query layer tells the screen about a result one timer tick after the answer arrives.
const tick = () => new Promise((resolve) => setTimeout(resolve));
const flush = () =>
  act(async () => {
    await tick();
    await tick();
  });
const region = (label: string) => screen.getByRole('region', { name: `${label} routines` });
const names = (label: string) =>
  within(region(label))
    .queryAllByRole('listitem')
    .map((li) => li.querySelector('span')?.textContent);

test('groups routines by category in the backend order and by sort order inside a group', () => {
  const groups = groupByCategory([
    { id: 2, name: 'Stretch', cadence: 'daily', category: 'exercise', sortOrder: 2 },
    { id: 1, name: 'Drink water', cadence: 'daily', category: 'wake', sortOrder: 1 },
    { id: 3, name: 'Push-ups', cadence: 'daily', category: 'exercise', sortOrder: 1 },
  ]);
  expect(groups.map((g) => g.key)).toEqual([
    'wake',
    'exercise',
    'diet',
    'housework',
    'care',
    'study',
    'reading',
  ]);
  expect(must(groups[1]).routines.map((r) => r.name)).toEqual(['Push-ups', 'Stretch']);
});

test('a routine with an unknown category shows in an Other group without an add form', async () => {
  routineApi([{ id: 7, name: 'Mystery habit', category: 'sleep' }]);
  render(<DailyRoutines />);
  const other = await screen.findByRole('region', { name: 'Other routines' });
  expect(within(other).getByText('Mystery habit')).toBeVisible();
  expect(within(other).queryByRole('form')).not.toBeInTheDocument();
});

test('the daily routine page lists all seven categories with empty states', async () => {
  routineApi();
  render(<DailyRoutines />);
  for (const label of [
    'Wake-up',
    'Exercise',
    'Diet',
    'Housework',
    'Self-care',
    'Study',
    'Reading',
  ]) {
    const group = await screen.findByRole('region', { name: `${label} routines` });
    expect(within(group).getByRole('heading', { level: 2, name: new RegExp(label) })).toBeVisible();
    expect(within(group).getByText('No routines yet')).toBeInTheDocument();
  }
});

test('a failed load offers a retry instead of empty categories and add forms (#538)', async () => {
  routineApi([{ id: 1, name: 'Read 30 min', category: 'reading' }]);
  const working = globalThis.fetch;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) =>
      url.startsWith('/api/routines')
        ? Promise.resolve(
            new Response(JSON.stringify({ error: 'A server error occurred' }), { status: 500 }),
          )
        : working(url, init),
    ),
  );
  render(<DailyRoutines />);
  expect(await findLive('alert')).toHaveTextContent('A server error occurred');
  expect(screen.queryByText('No routines yet')).not.toBeInTheDocument();
  expect(screen.queryByRole('form')).not.toBeInTheDocument();

  vi.stubGlobal('fetch', working);
  fireEvent.click(screen.getByRole('button', { name: 'Reload the list' }));
  expect(await screen.findByText('Read 30 min')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Reload the list' })).not.toBeInTheDocument();
});

test('add forms read as whole English phrases', async () => {
  routineApi();
  render(<DailyRoutines />);
  expect(await screen.findByRole('form', { name: 'Add an exercise routine' })).toBeVisible();
  expect(screen.getByRole('form', { name: 'Add a wake-up routine' })).toBeVisible();
  expect(screen.getByRole('textbox', { name: 'New exercise routine name' })).toBeVisible();
});

test('adding a routine posts it to its category and shows it in the list', async () => {
  const api = routineApi();
  render(<DailyRoutines />);
  const reading = await screen.findByRole('region', { name: 'Reading routines' });
  fireEvent.change(within(reading).getByRole('textbox', { name: 'New reading routine name' }), {
    target: { value: 'Read 10 pages' },
  });
  fireEvent.click(within(reading).getByRole('button', { name: 'Add' }));
  expect(
    await screen.findByText("Added the routine 'Read 10 pages' to Reading"),
  ).toBeInTheDocument();
  expect(api.writes).toEqual([
    {
      method: 'POST',
      path: '/api/routines',
      body: { name: 'Read 10 pages', cadence: 'daily', category: 'reading' },
    },
  ]);
  await waitFor(() => expect(names('Reading')).toEqual(['Read 10 pages']));
  expect(
    within(region('Reading')).getByRole('textbox', { name: 'New reading routine name' }),
  ).toHaveValue('');
});

test('an empty name or a server error shows an English alert and keeps the draft', async () => {
  const api = routineApi();
  render(<DailyRoutines />);
  const wake = await screen.findByRole('region', { name: 'Wake-up routines' });
  fireEvent.click(within(wake).getByRole('button', { name: 'Add' }));
  expect(await findLive('alert')).toHaveTextContent('Enter a routine name');
  expect(api.writes).toEqual([]);

  const input = within(wake).getByRole('textbox', { name: 'New wake-up routine name' });
  fireEvent.change(input, { target: { value: 'Duplicate' } });
  fireEvent.click(within(wake).getByRole('button', { name: 'Add' }));
  await waitFor(() =>
    expect(getLive('alert')).toHaveTextContent('This item is already registered'),
  );
  expect(
    within(region('Wake-up')).getByRole('textbox', { name: 'New wake-up routine name' }),
  ).toHaveValue('Duplicate');
});

test('routines can be reordered, renamed and archived after confirmation', async () => {
  const api = routineApi([
    { id: 1, name: 'Wake at 6', category: 'wake' },
    { id: 2, name: 'Drink water', category: 'wake' },
  ]);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  expect(names('Wake-up')).toEqual(['Wake at 6', 'Drink water']);
  expect(screen.getByRole('button', { name: 'Move Wake at 6 up' })).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'Move Drink water up' }));
  await waitFor(() => expect(names('Wake-up')).toEqual(['Drink water', 'Wake at 6']));
  expect(api.writes.at(-1)).toEqual({
    method: 'POST',
    path: '/api/routines/2/move',
    body: { direction: 'up' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Rename Wake at 6' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'New name for Wake at 6' }), {
    target: { value: 'Wake at 6:30' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(names('Wake-up')).toEqual(['Drink water', 'Wake at 6:30']));
  expect(api.writes.at(-1)).toEqual({
    method: 'PATCH',
    path: '/api/routines/1',
    body: { name: 'Wake at 6:30' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Archive Drink water' }));
  await waitFor(() => expect(names('Wake-up')).toEqual(['Wake at 6:30']));
  expect(api.writes.at(-1)).toEqual({
    method: 'POST',
    path: '/api/routines/2/archive',
    body: undefined,
  });
  expect(getLive('status')).toHaveTextContent('Past records are kept');
});

test('a routine changed elsewhere shows the English 404 and the list reloads', async () => {
  const api = routineApi([
    { id: 1, name: 'Wake at 6', category: 'wake' },
    { id: 2, name: 'Drink water', category: 'wake' },
  ]);
  render(<DailyRoutines />);
  await screen.findByText('Drink water');
  api.archiveElsewhere(2);
  fireEvent.click(screen.getByRole('button', { name: 'Move Drink water up' }));
  expect(await findLive('alert')).toHaveTextContent('Routine not found');
  await waitFor(() => expect(names('Wake-up')).toEqual(['Wake at 6']));
});

const twoRoutines = [
  { id: 1, name: 'Wake at 6', category: 'wake' },
  { id: 2, name: 'Drink water', category: 'wake' },
];
const button = (name: string) => screen.getByRole('button', { name });

test('saving a rename returns focus to its edit button', async () => {
  routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  fireEvent.click(button('Rename Wake at 6'));
  const input = screen.getByRole('textbox', { name: 'New name for Wake at 6' });
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: 'Wake up early' } });
  fireEvent.click(button('Save'));
  await waitFor(() => expect(button('Rename Wake up early')).toHaveFocus());
});

test('cancelling a rename returns focus to its edit button', async () => {
  routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  fireEvent.click(button('Rename Wake at 6'));
  fireEvent.click(button('Cancel'));
  await waitFor(() => expect(button('Rename Wake at 6')).toHaveFocus());
});

test('a rename that fails keeps the form and returns focus to its field', async () => {
  routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  fireEvent.click(button('Rename Wake at 6'));
  const input = screen.getByRole('textbox', { name: 'New name for Wake at 6' });
  fireEvent.change(input, { target: { value: 'Duplicate' } });
  input.blur();
  fireEvent.click(button('Save'));
  await findLive('alert');
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'New name for Wake at 6' })).toHaveFocus(),
  );
  expect(screen.getByRole('textbox', { name: 'New name for Wake at 6' })).toHaveValue('Duplicate');
});

test('renaming a routine that has gone moves focus to the add field', async () => {
  const api = routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  fireEvent.click(button('Rename Wake at 6'));
  api.archiveElsewhere(1);
  fireEvent.click(button('Save'));
  await findLive('alert');
  await waitFor(() =>
    expect(
      screen.queryByRole('textbox', { name: 'New name for Wake at 6' }),
    ).not.toBeInTheDocument(),
  );
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'New wake-up routine name' })).toHaveFocus(),
  );
});

test('moving a routine that has gone moves focus to the add field', async () => {
  const api = routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Drink water');
  api.archiveElsewhere(2);
  fireEvent.click(button('Move Drink water up'));
  await findLive('alert');
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'New wake-up routine name' })).toHaveFocus(),
  );
});

// The toast of an archive is module-global, so it must not leak into the next test.
afterEach(() => toast.dismiss());

test('Undo on the archive toast restores the routine at the end of its group (#413)', async () => {
  const api = routineApi([...twoRoutines, { id: 3, name: 'Stretch', category: 'wake' }]);
  render(
    <>
      <Toaster />
      <DailyRoutines />
    </>,
  );
  await screen.findByText('Stretch');
  fireEvent.click(button('Archive Wake at 6'));
  await waitFor(() => expect(screen.queryByText('Wake at 6')).not.toBeInTheDocument());
  fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
  await waitFor(() => expect(names('Wake-up')).toEqual(['Drink water', 'Stretch', 'Wake at 6']));
  expect(api.writes.at(-1)).toEqual({
    method: 'POST',
    path: '/api/routines/1/restore',
    body: undefined,
  });
});

test('on a touch screen a row swipes open to Archive instead of showing a button (#413)', async () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: query === '(pointer: coarse)' })),
  );
  const api = routineApi([...twoRoutines]);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  // One Archive control per row, and it is the swipe action.
  expect(screen.getAllByRole('button', { name: 'Archive Wake at 6' })).toHaveLength(1);
  expect(document.querySelectorAll('[data-slot="swipe-to-delete"]')).toHaveLength(2);
  fireEvent.click(button('Archive Wake at 6'));
  await waitFor(() => expect(screen.queryByText('Wake at 6')).not.toBeInTheDocument());
  expect(api.writes.at(-1)?.path).toBe('/api/routines/1/archive');
});

test('an archived routine can be restored from its section without the toast (#543)', async () => {
  const api = routineApi([...twoRoutines, { id: 3, name: 'Restore fails', category: 'wake' }]);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  const gets = () =>
    vi.mocked(fetch).mock.calls.filter(([url]) => String(url).includes('archived'));
  // Nothing is asked for while the section is closed.
  expect(gets()).toHaveLength(0);
  const section = screen.getByText('Archived routines').closest('details')!;
  section.open = true;
  fireEvent(section, new Event('toggle'));
  expect(await within(section).findByText('No archived routines')).toBeInTheDocument();

  fireEvent.click(button('Archive Wake at 6'));
  expect(await within(section).findByText('Wake at 6')).toBeInTheDocument();
  const restore = button('Restore Wake at 6');
  restore.focus();
  fireEvent.click(restore);
  expect(await within(section).findByText('No archived routines')).toBeInTheDocument();
  expect(names('Wake-up')).toContain('Wake at 6');
  expect(api.writes.at(-1)?.path).toBe('/api/routines/1/restore');
  await waitFor(() => expect(button('Rename Wake at 6')).toHaveFocus());

  // A refused restore says why and keeps the row.
  fireEvent.click(button('Archive Restore fails'));
  fireEvent.click(await within(section).findByRole('button', { name: 'Restore Restore fails' }));
  expect(await findLive('alert')).toHaveTextContent('Routine not found');
  expect(within(section).getByText('Restore fails')).toBeInTheDocument();
});

test('an archive that fails stays on its own row', async () => {
  routineApi([{ id: 1, name: 'Archive fails', category: 'wake' }, must(twoRoutines[1])]);
  render(<DailyRoutines />);
  await screen.findByText('Archive fails');
  fireEvent.click(button('Archive Archive fails'));
  await findLive('alert');
  await waitFor(() => expect(button('Rename Archive fails')).toHaveFocus());
});

test('moving a routine keeps focus on the same button', async () => {
  routineApi([...twoRoutines, { id: 3, name: 'Stretch', category: 'wake' }]);
  render(<DailyRoutines />);
  await screen.findByText('Stretch');
  fireEvent.click(button('Move Stretch up'));
  await waitFor(() => expect(names('Wake-up')).toEqual(['Wake at 6', 'Stretch', 'Drink water']));
  await waitFor(() => expect(button('Move Stretch up')).toHaveFocus());
});

test('a routine moved to the end of its group hands focus to the other direction', async () => {
  routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Drink water');
  // The pressed button keeps focus while disabled, as some browsers do; that is not moving on.
  button('Move Drink water up').focus();
  fireEvent.click(button('Move Drink water up'));
  await waitFor(() => expect(names('Wake-up')).toEqual(['Drink water', 'Wake at 6']));
  expect(button('Move Drink water up')).toBeDisabled();
  await waitFor(() => expect(button('Move Drink water down')).toHaveFocus());
});

test('archiving moves focus to the next routine, then the previous one', async () => {
  routineApi([...twoRoutines, { id: 3, name: 'Stretch', category: 'wake' }]);
  render(<DailyRoutines />);
  await screen.findByText('Stretch');
  fireEvent.click(button('Archive Drink water'));
  await waitFor(() => expect(button('Rename Stretch')).toHaveFocus());

  fireEvent.click(button('Archive Stretch'));
  await waitFor(() => expect(button('Rename Wake at 6')).toHaveFocus());
});

test('archiving the last routine of a group moves focus to the add field', async () => {
  routineApi([{ id: 1, name: 'Wake at 6', category: 'wake' }]);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  fireEvent.click(button('Archive Wake at 6'));
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'New wake-up routine name' })).toHaveFocus(),
  );
});

test('adding a routine returns focus to the add field, ready for the next one', async () => {
  routineApi();
  render(<DailyRoutines />);
  const reading = await screen.findByRole('region', { name: 'Reading routines' });
  fireEvent.change(within(reading).getByRole('textbox', { name: 'New reading routine name' }), {
    target: { value: 'Read 10 pages' },
  });
  fireEvent.click(within(reading).getByRole('button', { name: 'Add' }));
  await screen.findByText('Read 10 pages');
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: 'New reading routine name' })).toHaveFocus(),
  );
});

test('a change does not take focus back once the user has moved on', async () => {
  routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  // Answers wait until released, as on a slow connection.
  const working = vi.mocked(fetch).getMockImplementation()!;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => gate.then(() => working(url, init))),
  );
  const wake = screen.getByRole('textbox', { name: 'New wake-up routine name' });
  wake.focus();
  fireEvent.change(wake, { target: { value: 'Morning stretch' } });
  fireEvent.click(within(region('Wake-up')).getByRole('button', { name: 'Add' }));

  const reading = screen.getByRole('textbox', { name: 'New reading routine name' });
  reading.focus();
  release();
  await screen.findByText('Morning stretch');
  await flush();
  expect(reading).toHaveFocus();
});

test('a reload from elsewhere does not move focus', async () => {
  routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  const add = screen.getByRole('textbox', { name: 'New exercise routine name' });
  add.focus();
  const loads = vi.mocked(fetch).mock.calls.length;
  document.dispatchEvent(new Event('visibilitychange'));
  await flush();
  // The routines and the projects a routine can link to.
  expect(vi.mocked(fetch).mock.calls.length).toBe(loads + 2);
  expect(add).toHaveFocus();
});

test('on a touch screen no field takes focus, so no keyboard pops up unasked', async () => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: query === '(pointer: coarse)' })),
  );
  routineApi([{ id: 1, name: 'Wake at 6', category: 'wake' }]);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  fireEvent.click(button('Archive Wake at 6'));
  await waitFor(() => expect(screen.queryByText('Wake at 6')).not.toBeInTheDocument());
  await flush();
  expect(screen.getByRole('textbox', { name: 'New wake-up routine name' })).not.toHaveFocus();
});

// Projects and project links on top of a routine fake; a save follows failLink.
function linkApi(seed: Seed[], options: { failLink?: boolean } = {}) {
  routineApi(seed);
  const working = vi.mocked(fetch).getMockImplementation()!;
  const linkWrites: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if (url === '/api/project-links')
        return Promise.resolve(
          new Response(
            JSON.stringify({
              projects: [{ id: 7, name: 'Reading log', url: 'https://books.example/' }],
            }),
          ),
        );
      if (url.endsWith('/project-link')) {
        linkWrites.push({ url, body: JSON.parse(String(init?.body)) });
        return Promise.resolve(
          options.failLink
            ? new Response(JSON.stringify({ error: 'Routine or project not found' }), {
                status: 404,
              })
            : new Response(JSON.stringify({ routine: {} })),
        );
      }
      return working(url, init);
    }),
  );
  return linkWrites;
}

const linkSelect = () => screen.findByRole('combobox', { name: 'Project to link to Read 30 min' });

test('a routine can be linked to a registered project, and focus stays on the choice', async () => {
  const writes = linkApi([{ id: 1, name: 'Read 30 min', category: 'reading' }]);
  render(<DailyRoutines />);
  const select = await linkSelect();
  expect(select).toHaveValue('');
  select.focus();
  fireEvent.change(select, { target: { value: '7' } });
  await screen.findByText("Linked a project to the routine 'Read 30 min'");
  expect(writes).toEqual([{ url: '/api/routines/1/project-link', body: { projectLinkId: 7 } }]);
  await waitFor(async () => expect(await linkSelect()).toHaveFocus());
});

test('a routine already linked shows its project, and unlinking sends null', async () => {
  const writes = linkApi([
    { id: 1, name: 'Read 30 min', category: 'reading', projectLinkId: 7 } as Seed,
  ]);
  render(<DailyRoutines />);
  const select = await linkSelect();
  await waitFor(() => expect(select).toHaveValue('7'));
  fireEvent.change(select, { target: { value: '' } });
  await screen.findByText("Unlinked the routine 'Read 30 min'");
  expect(writes).toEqual([{ url: '/api/routines/1/project-link', body: { projectLinkId: null } }]);
});

test('a link that fails shows the English error and leaves the choice as it was', async () => {
  linkApi([{ id: 1, name: 'Read 30 min', category: 'reading' }], { failLink: true });
  render(<DailyRoutines />);
  const select = await linkSelect();
  fireEvent.change(select, { target: { value: '7' } });
  expect(await findLive('alert')).toHaveTextContent('Routine or project not found');
  expect(await linkSelect()).toHaveValue('');
});

test('with no projects registered a routine offers no link', async () => {
  routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  await flush();
  expect(screen.queryByRole('combobox', { name: /^Project to link/ })).not.toBeInTheDocument();
});

// Writes wait until released, as on a slow connection.
function holdWrites() {
  const working = vi.mocked(fetch).getMockImplementation()!;
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) =>
      (init?.method ?? 'GET') === 'GET' ? working(url, init) : gate.then(() => working(url, init)),
    ),
  );
  return () => release();
}

test('only the add button that was pressed spins', async () => {
  routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  const release = holdWrites();
  fireEvent.change(screen.getByRole('textbox', { name: 'New wake-up routine name' }), {
    target: { value: 'Morning stretch' },
  });
  fireEvent.click(within(region('Wake-up')).getByRole('button', { name: 'Add' }));
  await flush();
  expect(screen.getAllByRole('status', { name: 'Saving' })).toHaveLength(1);
  expect(within(region('Wake-up')).getByRole('status', { name: 'Saving' })).toBeInTheDocument();
  release();
  await screen.findByText('Morning stretch');
  await waitFor(() =>
    expect(screen.queryByRole('status', { name: 'Saving' })).not.toBeInTheDocument(),
  );
});

test('moving a routine spins nothing, and an archive spins only its own row', async () => {
  routineApi(twoRoutines);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  const release = holdWrites();
  fireEvent.click(button('Move Drink water up'));
  await flush();
  expect(screen.queryByRole('status', { name: /ing/ })).not.toBeInTheDocument();
  release();
  await waitFor(() => expect(button('Rename Drink water')).not.toBeDisabled());

  const again = holdWrites();
  fireEvent.click(button('Archive Wake at 6'));
  await flush();
  expect(
    within(button('Archive Wake at 6')).getByRole('status', { name: 'Working' }),
  ).toBeInTheDocument();
  expect(screen.getAllByRole('status', { name: /ing/ })).toHaveLength(1);
  again();
  // The archive and the reload that follows finish inside the test.
  await waitFor(() => expect(screen.queryByText('Wake at 6')).not.toBeInTheDocument());
  await waitFor(() =>
    expect(screen.queryByRole('status', { name: /ing/ })).not.toBeInTheDocument(),
  );
  expect(screen.getByText('Drink water')).toBeVisible();
});

test('a failed project list says so instead of looking like no projects', async () => {
  routineApi(twoRoutines);
  const working = vi.mocked(fetch).getMockImplementation()!;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) =>
      url === '/api/project-links'
        ? Promise.resolve(
            new Response(JSON.stringify({ error: 'A server error occurred' }), { status: 500 }),
          )
        : working(url, init),
    ),
  );
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  await flush();
  expect(getLive('alert')).toHaveTextContent(
    'Could not load the projects a routine can link to. A server error occurred',
  );
  expect(screen.queryByRole('combobox', { name: /^Project to link/ })).not.toBeInTheDocument();
});

test('a daily routine can be added on chosen weekdays, which the list then shows', async () => {
  const api = routineApi();
  render(<DailyRoutines />);
  const exercise = await screen.findByRole('region', { name: 'Exercise routines' });
  fireEvent.change(within(exercise).getByRole('textbox', { name: 'New exercise routine name' }), {
    target: { value: 'Run' },
  });
  for (const day of ['Wednesday', 'Monday', 'Friday'])
    fireEvent.click(within(exercise).getByRole('button', { name: day }));
  expect(within(exercise).getByRole('button', { name: 'Monday' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  fireEvent.click(within(exercise).getByRole('button', { name: 'Add' }));
  expect(await screen.findByText("Added the routine 'Run' to Exercise")).toBeInTheDocument();
  expect(must(api.writes[0]).body).toEqual({
    name: 'Run',
    cadence: 'daily',
    category: 'exercise',
    weekdays: [1, 3, 5],
  });
  // The choice is cleared for the next routine.
  expect(within(exercise).getByRole('button', { name: 'Monday' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await waitFor(() => expect(within(exercise).getByText('Mon, Wed, Fri')).toBeInTheDocument());
});

test('a unit and target can be set when adding, and are shown in the list (#246)', async () => {
  const api = routineApi();
  render(<DailyRoutines />);
  const reading = await screen.findByRole('region', { name: 'Reading routines' });
  fireEvent.change(within(reading).getByRole('textbox', { name: 'New reading routine name' }), {
    target: { value: 'Read' },
  });
  // The target appears only once there is a unit.
  expect(within(reading).queryByRole('spinbutton')).toBeNull();
  fireEvent.change(within(reading).getByRole('combobox', { name: /^Unit for the new Reading/ }), {
    target: { value: ' pages ' },
  });
  fireEvent.change(within(reading).getByRole('textbox', { name: /^Target amount/ }), {
    target: { value: '20' },
  });
  fireEvent.click(within(reading).getByRole('button', { name: 'Add' }));
  expect(await screen.findByText("Added the routine 'Read' to Reading")).toBeInTheDocument();
  expect(must(api.writes[0]).body).toEqual({
    name: 'Read',
    cadence: 'daily',
    category: 'reading',
    unit: 'pages',
    targetAmount: 20,
  });
  await waitFor(() => expect(within(reading).getByText('pages, target 20')).toBeInTheDocument());
});

test('a unit already used is picked from a list when adding (#330)', async () => {
  routineApi([{ id: 5, name: 'Read', category: 'reading', unit: 'chapters' }]);
  render(<DailyRoutines />);
  const reading = await screen.findByRole('region', { name: 'Reading routines' });
  const unit = within(reading).getByRole('combobox', { name: /^Unit for the new Reading/ });
  fireEvent.keyDown(unit, { key: 'ArrowDown' });
  fireEvent.click(await within(reading).findByRole('option', { name: 'chapters' }));
  expect(unit).toHaveValue('chapters');
});

test('a unit and target are added later and can then change (#276)', async () => {
  const api = routineApi([{ id: 5, name: 'Read', category: 'reading' }]);
  render(<DailyRoutines />);
  const reading = await screen.findByRole('region', { name: 'Reading routines' });
  fireEvent.click(within(reading).getByRole('button', { name: 'Set the amount of Read' }));
  // The target box appears once there is a unit.
  expect(within(reading).queryByRole('spinbutton')).toBeNull();
  fireEvent.change(within(reading).getByRole('combobox', { name: 'Unit for Read' }), {
    target: { value: ' pages ' },
  });
  fireEvent.change(within(reading).getByRole('textbox', { name: 'Target amount for Read' }), {
    target: { value: '20' },
  });
  fireEvent.click(within(reading).getByRole('button', { name: 'Save' }));
  expect(await screen.findByText("Saved the amount of the routine 'Read'")).toBeInTheDocument();
  expect(api.writes[0]).toEqual({
    method: 'PUT',
    path: '/api/routines/5/amount',
    body: { unit: 'pages', targetAmount: 20 },
  });
  await waitFor(() => expect(within(reading).getByText('pages, target 20')).toBeInTheDocument());

  // The unit can change; the form says what happens to recorded amounts.
  fireEvent.click(within(reading).getByRole('button', { name: 'Set the amount of Read' }));
  expect(within(reading).getByText(/Removing the unit hides them/)).toBeInTheDocument();
  expect(within(reading).getByRole('combobox', { name: 'Unit for Read' })).toHaveValue('pages');
  fireEvent.change(within(reading).getByRole('combobox', { name: 'Unit for Read' }), {
    target: { value: 'chapters' },
  });
  fireEvent.change(within(reading).getByRole('textbox', { name: 'Target amount for Read' }), {
    target: { value: '' },
  });
  fireEvent.click(within(reading).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(within(reading).getByText('chapters')).toBeInTheDocument());
  expect(must(api.writes[1]).body).toEqual({ unit: 'chapters', targetAmount: null });
});

test('saving the amount form with nothing set is allowed and cancel closes it (#276)', async () => {
  const api = routineApi([{ id: 5, name: 'Read', category: 'reading' }]);
  render(<DailyRoutines />);
  const reading = await screen.findByRole('region', { name: 'Reading routines' });
  fireEvent.click(within(reading).getByRole('button', { name: 'Set the amount of Read' }));
  fireEvent.click(within(reading).getByRole('button', { name: 'Cancel' }));
  expect(within(reading).queryByRole('form', { name: 'Amount of Read' })).toBeNull();
  fireEvent.click(within(reading).getByRole('button', { name: 'Set the amount of Read' }));
  fireEvent.click(within(reading).getByRole('button', { name: 'Save' }));
  expect(await screen.findByText("Saved the amount of the routine 'Read'")).toBeInTheDocument();
  expect(must(api.writes[0]).body).toEqual({ unit: null, targetAmount: null });
});

test('the weekdays of a daily routine are edited and sent as a whole (#276)', async () => {
  const api = routineApi([{ id: 5, name: 'Run', category: 'exercise', weekdays: [1, 3] }]);
  render(<DailyRoutines />);
  const exercise = await screen.findByRole('region', { name: 'Exercise routines' });
  fireEvent.click(within(exercise).getByRole('button', { name: 'Set the schedule of Run' }));
  const form = within(exercise).getByRole('form', { name: 'Schedule of Run' });
  expect(within(form).getByRole('button', { name: 'Monday' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  expect(within(form).getByText(/applies to the whole history/)).toBeInTheDocument();
  expect(within(form).queryByText(/converts your checks/)).toBeNull();
  fireEvent.click(within(form).getByRole('button', { name: 'Friday' }));
  fireEvent.click(within(form).getByRole('button', { name: 'Monday' }));
  fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
  expect(await screen.findByText("Saved the schedule of the routine 'Run'")).toBeInTheDocument();
  expect(api.writes[0]).toEqual({
    method: 'PUT',
    path: '/api/routines/5/schedule',
    body: { weekdays: [3, 5] },
  });

  // Clearing every day means every day.
  fireEvent.click(within(exercise).getByRole('button', { name: 'Set the schedule of Run' }));
  const again = within(exercise).getByRole('form', { name: 'Schedule of Run' });
  fireEvent.click(within(again).getByRole('button', { name: 'Wednesday' }));
  fireEvent.click(within(again).getByRole('button', { name: 'Friday' }));
  expect(within(again).getByText('Every day unless you choose days')).toBeInTheDocument();
  fireEvent.click(within(again).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.writes).toHaveLength(2));
  expect(must(api.writes[1]).body).toEqual({ weekdays: null });
});

test('a weekly routine switches between once and several times a week with a notice (#276)', async () => {
  const api = routineApi([{ id: 8, name: 'Clean', cadence: 'weekly', category: null }]);
  render(<WeeklyRoutines />);
  const button = await screen.findByRole('button', { name: 'Set the schedule of Clean' });
  fireEvent.click(button);
  const form = screen.getByRole('form', { name: 'Schedule of Clean' });
  expect(within(form).getByText(/day each check was made is lost/)).toBeInTheDocument();
  fireEvent.change(within(form).getByRole('textbox', { name: 'Times per week for Clean' }), {
    target: { value: '3' },
  });
  fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
  expect(await screen.findByText("Saved the schedule of the routine 'Clean'")).toBeInTheDocument();
  expect(api.writes[0]).toEqual({
    method: 'PUT',
    path: '/api/routines/8/schedule',
    body: { timesPerWeek: 3 },
  });
  expect(screen.queryByRole('form', { name: 'Schedule of Clean' })).toBeNull();
});

test('a routine picked up by its grip and moved with the keys is one request with its new place (#413)', async () => {
  const api = routineApi([
    { id: 1, name: 'Wake at 6', category: 'wake' },
    { id: 2, name: 'Drink water', category: 'wake' },
    { id: 3, name: 'Stretch', category: 'wake' },
  ]);
  render(<DailyRoutines />);
  await screen.findByText('Wake at 6');
  const grip = screen.getByRole('button', { name: 'Reorder Wake at 6' });
  grip.focus();
  fireEvent.keyDown(grip, { key: ' ' });
  fireEvent.keyDown(grip, { key: 'ArrowDown' });
  await waitFor(() => expect(names('Wake-up')).toEqual(['Drink water', 'Wake at 6', 'Stretch']));
  // A swap of neighbours reads the same either way; one request puts the pair in the new order.
  await waitFor(() =>
    expect(api.writes).toEqual([
      { method: 'POST', path: '/api/routines/2/move', body: { position: 0 } },
    ]),
  );
  // The buttons are still there as the plain way.
  expect(screen.getByRole('button', { name: 'Move Stretch up' })).toBeEnabled();
});

test('the times a week is a stepper from once to 7, and once is saved as no count (#413)', async () => {
  const api = routineApi([{ id: 8, name: 'Clean', cadence: 'weekly', category: null }]);
  render(<WeeklyRoutines />);
  fireEvent.click(await screen.findByRole('button', { name: 'Set the schedule of Clean' }));
  const form = screen.getByRole('form', { name: 'Schedule of Clean' });
  const field = within(form).getByRole('textbox', { name: 'Times per week for Clean' });
  expect(field).toHaveValue('1');
  fireEvent.click(within(form).getByRole('button', { name: 'Increase times per week for Clean' }));
  expect(field).toHaveValue('2');
  fireEvent.click(within(form).getByRole('button', { name: 'Decrease times per week for Clean' }));
  expect(field).toHaveValue('1');
  // Typing past the limit is not taken.
  fireEvent.change(field, { target: { value: '9' } });
  expect(field).toHaveValue('1');
  fireEvent.click(within(form).getByRole('button', { name: 'Increase times per week for Clean' }));
  fireEvent.click(within(form).getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(api.writes).toHaveLength(1));
  expect(must(api.writes[0]).body).toEqual({ timesPerWeek: 2 });
});

// #549 The order changes on screen at once and is saved when it stays still.
const three = [
  { id: 1, name: 'Wake at 6', category: 'wake' },
  { id: 2, name: 'Drink water', category: 'wake' },
  { id: 3, name: 'Stretch', category: 'wake' },
];
async function pickUp(name: string) {
  const grip = await screen.findByRole('button', { name: `Reorder ${name}` });
  grip.focus();
  fireEvent.keyDown(grip, { key: ' ' });
  // A move draws the list again, so the grip is looked up for each key.
  return (key: string) =>
    fireEvent.keyDown(screen.getByRole('button', { name: `Reorder ${name}` }), { key });
}

test('two quick arrow presses move a routine two places with one request (#549)', async () => {
  const api = routineApi(three);
  render(<DailyRoutines />);
  const press = await pickUp('Wake at 6');
  press('ArrowDown');
  press('ArrowDown');
  expect(names('Wake-up')).toEqual(['Drink water', 'Stretch', 'Wake at 6']);
  expect(screen.getByText('Moved Wake at 6, position 3 of 3.')).toBeInTheDocument();
  await screen.findByText('Saved the new order');
  expect(api.writes).toEqual([
    { method: 'POST', path: '/api/routines/1/move', body: { position: 2 } },
  ]);
  await flush();
  expect(names('Wake-up')).toEqual(['Drink water', 'Stretch', 'Wake at 6']);
});

test('Escape before the order is saved puts it back and sends nothing (#549)', async () => {
  const api = routineApi(three);
  render(<DailyRoutines />);
  const press = await pickUp('Wake at 6');
  press('ArrowDown');
  press('ArrowDown');
  press('Escape');
  expect(names('Wake-up')).toEqual(['Wake at 6', 'Drink water', 'Stretch']);
  // Longer than the wait before a save.
  await act(() => new Promise((resolve) => setTimeout(resolve, 600)));
  expect(api.writes).toEqual([]);
});

test('Escape after a move was saved puts the order back on the server too (#549)', async () => {
  const api = routineApi(three);
  render(<DailyRoutines />);
  const press = await pickUp('Wake at 6');
  press('ArrowDown');
  press('ArrowDown');
  await waitFor(() => expect(api.writes).toHaveLength(1));
  await flush();
  press('Escape');
  expect(names('Wake-up')).toEqual(['Wake at 6', 'Drink water', 'Stretch']);
  await waitFor(() => expect(api.writes).toHaveLength(2));
  expect(api.writes[1]).toEqual({
    method: 'POST',
    path: '/api/routines/1/move',
    body: { position: 0 },
  });
  await flush();
  expect(names('Wake-up')).toEqual(['Wake at 6', 'Drink water', 'Stretch']);
});

test('two routines moved in a row are saved one after the other (#549)', async () => {
  const api = routineApi([...three, { id: 4, name: 'Shower', category: 'wake' }]);
  render(<DailyRoutines />);
  const first = await pickUp('Wake at 6');
  first('ArrowDown');
  first('ArrowDown');
  first(' ');
  const second = await pickUp('Shower');
  second('ArrowUp');
  second('ArrowUp');
  second('ArrowUp');
  const expected = ['Shower', 'Drink water', 'Stretch', 'Wake at 6'];
  expect(names('Wake-up')).toEqual(expected);
  await waitFor(() => expect(api.writes).toHaveLength(2));
  expect(api.writes.map(({ path, body }) => [path, body])).toEqual([
    ['/api/routines/1/move', { position: 2 }],
    ['/api/routines/4/move', { position: 0 }],
  ]);
  await flush();
  expect(names('Wake-up')).toEqual(expected);
});

test('an order the server refuses is put back with a message (#549)', async () => {
  routineApi([{ id: 1, name: 'Move fails', category: 'wake' }, ...three.slice(1)]);
  render(<DailyRoutines />);
  const press = await pickUp('Move fails');
  press('ArrowDown');
  press('ArrowDown');
  expect(names('Wake-up')).toEqual(['Drink water', 'Stretch', 'Move fails']);
  expect(await findLive('alert')).toHaveTextContent('The new order was not saved');
  expect(names('Wake-up')).toEqual(['Move fails', 'Drink water', 'Stretch']);
});

test('a move still waiting is saved when the page is left, and before another change (#549)', async () => {
  const api = routineApi(three);
  const { unmount } = render(<DailyRoutines />);
  const press = await pickUp('Wake at 6');
  press('ArrowDown');
  press('ArrowDown');
  fireEvent.click(screen.getByRole('button', { name: 'Move Drink water down' }));
  await waitFor(() => expect(api.writes).toHaveLength(2));
  expect(api.writes.map(({ body }) => body)).toEqual([{ position: 2 }, { direction: 'down' }]);
  await flush();
  const again = await pickUp('Stretch');
  again('ArrowDown');
  again('ArrowDown');
  unmount();
  await waitFor(() => expect(api.writes).toHaveLength(3));
  expect(api.writes[2]).toMatchObject({ path: '/api/routines/3/move', body: { position: 2 } });
});

test('a daily routine moves to another category from its rename form (#546)', async () => {
  const api = routineApi([...three, { id: 4, name: 'Run', category: 'exercise' }]);
  render(<DailyRoutines />);
  fireEvent.click(await screen.findByRole('button', { name: 'Rename Stretch' }));
  const category = screen.getByRole('combobox', { name: 'Category of Stretch' });
  expect(category).toHaveValue('wake');
  fireEvent.change(category, { target: { value: 'exercise' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(names('Exercise')).toEqual(['Run', 'Stretch']));
  expect(names('Wake-up')).toEqual(['Wake at 6', 'Drink water']);
  expect(api.writes).toEqual([
    { method: 'PATCH', path: '/api/routines/3', body: { name: 'Stretch', category: 'exercise' } },
  ]);
  expect(getLive('status')).toHaveTextContent("Moved the routine 'Stretch' to Exercise");
  await waitFor(() => expect(screen.getByRole('button', { name: 'Rename Stretch' })).toHaveFocus());
});

test('a weekly routine has no category to choose (#546)', async () => {
  routineApi([{ id: 8, name: 'Clean', cadence: 'weekly', category: null }]);
  render(<WeeklyRoutines />);
  fireEvent.click(await screen.findByRole('button', { name: 'Rename Clean' }));
  expect(screen.getByRole('textbox', { name: 'New name for Clean' })).toBeInTheDocument();
  expect(screen.queryByRole('combobox', { name: 'Category of Clean' })).not.toBeInTheDocument();
});

test('a rename leaves a category changed elsewhere alone (#546)', async () => {
  const api = routineApi(three);
  render(<DailyRoutines />);
  fireEvent.click(await screen.findByRole('button', { name: 'Rename Stretch' }));
  api.recategoriseElsewhere(3, 'exercise');
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await waitFor(() =>
    expect(
      within(screen.getByRole('region', { name: 'Exercise routines' })).getByRole('form', {
        name: 'Rename Stretch',
      }),
    ).toBeInTheDocument(),
  );
  fireEvent.change(screen.getByRole('textbox', { name: 'New name for Stretch' }), {
    target: { value: 'Stretch well' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await waitFor(() => expect(names('Exercise')).toEqual(['Stretch well']));
  expect(api.writes[0]?.body).toEqual({ name: 'Stretch well' });
});
