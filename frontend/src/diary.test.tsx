import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Link, useLocation } from 'react-router';
import { describe, expect, test, vi } from 'vitest';

import { Diary } from './diary';
import { draftKey as storedDraftKey } from './diary-draft';
import { formatDate } from './lib/format';
import { findLive, getLive, queryLive } from './test/live';
import { must } from './test/must.js';
import { renderInRouter as render } from './test/router';

type Entry = {
  date: string;
  body: string;
  goodNote: string | null;
  regretNote: string | null;
  tomorrowNote: string | null;
  mood?: number | null;
  energy?: number | null;
};

const today = '2026-10-22';

// A fake diary API with state, like the server: one entry per date and an English 400 for an empty
// body. A plain object rather than a Response resolves in microtasks only, so flush() is exact.
const refused = (path: string, message: string) => ({
  error: message,
  fields: [{ path, message }],
});

function diaryApi(seed: Entry[] = []) {
  // The server's date; `setToday` moves it on.
  let serverDay = today;
  const entries = new Map(seed.map((entry) => [entry.date, entry]));
  const writes: { path: string; body: Record<string, string | number | null> }[] = [];
  let failNextLoad = false;
  let failNextSave = false;
  let progress = { checked: 2, total: 5 };
  let routines: {
    id: number;
    name: string;
    category: string;
    checked: boolean;
    skipped: boolean;
    skipReason: string | null;
  }[] = [
    { id: 1, name: 'Wake at 6', category: 'wake', checked: true, skipped: false, skipReason: null },
    {
      id: 2,
      name: 'Stretch',
      category: 'evening',
      checked: false,
      skipped: false,
      skipReason: null,
    },
  ];
  let heldLoad: (() => void) | null = null;
  let holdNextLoad = false;
  let heldSave: (() => void) | null = null;
  let holdNextSave = false;
  const reply = (status: number, body: unknown) =>
    Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });
  const shift = (date: string, days: number) =>
    new Date(Date.parse(`${date}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') {
        if (failNextLoad) {
          failNextLoad = false;
          return reply(500, { error: 'A server error occurred' });
        }
        const date = new URL(url, 'http://localhost').searchParams.get('date') ?? serverDay;
        if (date < '2000-01-01')
          return reply(400, {
            error: 'Diary entries can only be written from 2000-01-01 on',
          });
        const response = reply(200, {
          date,
          today: serverDay,
          previousDate: shift(date, -1),
          nextDate: date < serverDay ? shift(date, 1) : null,
          progress,
          routines,
          entry: entries.get(date) ?? null,
        });
        if (!holdNextLoad) return response;
        holdNextLoad = false;
        return new Promise((resolve) => {
          heldLoad = () => resolve(response);
        });
      }
      const body = JSON.parse(String(init?.body)) as Record<string, string> & {
        mood: number | null;
        energy: number | null;
      };
      writes.push({ path: url, body });
      if (failNextSave) {
        failNextSave = false;
        return reply(500, { error: 'A server error occurred' });
      }
      if (!must(body['body']).trim()) {
        const refusal = reply(400, refused('body', 'Enter the diary entry'));
        if (!holdNextSave) return refusal;
        holdNextSave = false;
        return new Promise((resolve) => {
          heldSave = () => resolve(refusal);
        });
      }
      if (must(body['body']).length > 5000)
        return reply(400, refused('body', 'The diary entry must be 5000 characters or fewer'));
      if (must(body['goodNote']).length > 1000)
        return reply(400, refused('goodNote', 'Good points must be 1000 characters or fewer'));
      // An older server answers a 400 without `fields`.
      if (must(body['regretNote']).length > 1000)
        return reply(400, { error: 'Regrets must be 1000 characters or fewer' });
      const date = must(url.split('/')[3]);
      const entry = {
        date,
        body: must(body['body']).trim(),
        goodNote: must(body['goodNote']).trim() || null,
        regretNote: must(body['regretNote']).trim() || null,
        tomorrowNote: must(body['tomorrowNote']).trim() || null,
        mood: body.mood,
        energy: body.energy,
      };
      entries.set(date, entry);
      const response = reply(200, { entry });
      if (!holdNextSave) return response;
      holdNextSave = false;
      return new Promise((resolve) => {
        heldSave = () => resolve(response);
      });
    }),
  );
  return {
    writes,
    setToday: (date: string) => (serverDay = date),
    failNextLoad: () => (failNextLoad = true),
    failNextSave: () => (failNextSave = true),
    setRoutines: (value: typeof routines) => (routines = value),
    setProgress: (value: { checked: number; total: number }) => (progress = value),
    holdNextLoad: () => (holdNextLoad = true),
    releaseLoad: () => heldLoad?.(),
    holdNextSave: () => (holdNextSave = true),
    releaseSave: () => heldSave?.(),
  };
}

// The query layer tells the screen about a result one timer tick after the answer arrives.
const tick = () => new Promise((resolve) => setTimeout(resolve));
const flush = () =>
  act(async () => {
    await tick();
    await tick();
  });

const field = (label: string) => screen.findByRole('textbox', { name: label });

const type = async (label: string, value: string) =>
  fireEvent.change(await field(label), { target: { value } });

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

const saved: Entry = {
  date: today,
  body: 'A good day',
  goodNote: 'Woke up early',
  regretNote: null,
  tomorrowNote: null,
};

const draftKey = storedDraftKey;

const empty = { body: '', goodNote: '', regretNote: '', tomorrowNote: '' };

// The one place a stored draft is built, as the app writes it.
const draftJson = ({
  date = today,
  form = {},
  base = empty,
}: { date?: string; form?: Partial<typeof empty>; base?: typeof empty } = {}) =>
  JSON.stringify({ date, form: { ...empty, ...form }, base });

const seedDraft = (date: string, body: string, base = empty) =>
  localStorage.setItem(draftKey, draftJson({ date, form: { body }, base }));

const leaving = () => {
  const event = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

const otherTab = (newValue: string | null) =>
  act(() => {
    window.dispatchEvent(new StorageEvent('storage', { key: draftKey, newValue }));
  });

const theirDraft = draftJson({ form: { body: "Other tab's text" } });

describe('showing and saving an entry', () => {
  test('shows today with its routine progress and an empty form', async () => {
    diaryApi();
    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('');
    expect(
      screen.getByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
    ).toBeVisible();
    expect(screen.getByText('Daily routines 2/5 done')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next day' })).toBeDisabled();
  });

  test('a day before any routine existed shows no routine progress', async () => {
    const api = diaryApi();
    api.setProgress({ checked: 0, total: 0 });
    render(<Diary />);
    await field('Looking back on the day');
    // The screen renders "Daily routines 0/0 done"; the match is case-insensitive so it can really fail.
    expect(screen.queryByText(/Daily routines/i)).not.toBeInTheDocument();
  });

  test('a day with routines shows its progress', async () => {
    const api = diaryApi();
    api.setProgress({ checked: 1, total: 3 });
    render(<Diary />);
    await field('Looking back on the day');
    expect(screen.getByText(/Daily routines/i)).toHaveTextContent('Daily routines 1/3 done');
  });

  test("lists the day's routines as done or not done, read-only", async () => {
    diaryApi();
    render(<Diary />);
    await field('Looking back on the day');
    const region = screen.getByRole('region', { name: 'Checks for this day' });
    const items = within(region).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Wake at 6');
    expect(items[0]).toHaveTextContent('Done');
    expect(items[1]).toHaveTextContent('Stretch');
    expect(items[1]).toHaveTextContent('Not done');
    expect(within(region).queryByRole('button')).not.toBeInTheDocument();
  });

  test('a skipped routine is listed as skipped with its reason, not as not done', async () => {
    const api = diaryApi();
    api.setRoutines([
      {
        id: 1,
        name: 'Wake at 6',
        category: 'wake',
        checked: false,
        skipped: true,
        skipReason: 'Sick in bed',
      },
      { id: 2, name: 'Read', category: 'evening', checked: false, skipped: true, skipReason: null },
    ]);
    render(<Diary />);
    await field('Looking back on the day');
    const items = within(screen.getByRole('region', { name: 'Checks for this day' })).getAllByRole(
      'listitem',
    );
    expect(items[0]).toHaveTextContent('Skipped');
    expect(items[0]).not.toHaveTextContent('Not done');
    expect(items[0]).toHaveTextContent('Reason: Sick in bed');
    expect(items[1]).toHaveTextContent('Skipped');
    expect(items[1]).not.toHaveTextContent('Reason');
  });

  test('a day without routines shows no checks section', async () => {
    const api = diaryApi();
    api.setRoutines([]);
    render(<Diary />);
    await field('Looking back on the day');
    expect(screen.queryByRole('region', { name: 'Checks for this day' })).not.toBeInTheDocument();
  });

  test('mood and energy scores are saved, reload with the day and can be cleared', async () => {
    const api = diaryApi();
    render(<Diary />);
    await type('Looking back on the day', 'Text');
    const mood = screen.getByRole('group', { name: 'Mood (optional)' });
    const energy = screen.getByRole('group', { name: 'Energy (optional)' });
    expect(within(mood).getAllByRole('radio')).toHaveLength(5);
    fireEvent.click(within(mood).getByRole('radio', { name: '4' }));
    fireEvent.click(within(energy).getByRole('radio', { name: '2' }));
    expect(screen.getByText('You have unsaved changes')).toBeInTheDocument();
    press('Save');
    await flush();
    expect(must(api.writes[0]).body).toMatchObject({ mood: 4, energy: 2 });
    expect(within(mood).getByRole('radio', { name: '4' })).toBeChecked();
    fireEvent.click(within(mood).getByRole('button', { name: /Clear/ }));
    expect(within(mood).getByRole('radio', { name: '4' })).not.toBeChecked();
    press('Save');
    await flush();
    expect(must(api.writes[1]).body).toMatchObject({ mood: null, energy: 2 });
  });

  test('discarding puts the saved scores back', async () => {
    diaryApi([{ ...saved, mood: 3, energy: null }]);
    render(<Diary />);
    await field('Looking back on the day');
    const mood = screen.getByRole('group', { name: 'Mood (optional)' });
    expect(within(mood).getByRole('radio', { name: '3' })).toBeChecked();
    fireEvent.click(within(mood).getByRole('radio', { name: '5' }));
    press('Discard');
    press('Confirm discard');
    expect(within(mood).getByRole('radio', { name: '3' })).toBeChecked();
  });

  test('saving sends every field and keeps the text after a reload', async () => {
    const api = diaryApi();
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', '  A good day ');
    await type('What went well (optional)', 'Woke up early');
    expect(screen.getByText('You have unsaved changes')).toBeInTheDocument();
    // #414 The state beside Save: the draft is kept on this device, then Saved after the save.
    expect(screen.getByText(/Draft kept on this device/)).toBeInTheDocument();
    press('Save');
    await flush();
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.queryByText(/Draft kept on this device/)).not.toBeInTheDocument();
    expect(api.writes).toEqual([
      {
        path: `/api/diary/${today}`,
        body: {
          body: '  A good day ',
          goodNote: 'Woke up early',
          regretNote: '',
          tomorrowNote: '',
          mood: null,
          energy: null,
        },
      },
    ]);
    expect(getLive('status')).toHaveTextContent('Saved the diary entry for Oct 22, 2026');
    // The form shows what the server stored, and nothing is left unsaved.
    expect(await field('Looking back on the day')).toHaveValue('A good day');
    expect(screen.queryByText('You have unsaved changes')).not.toBeInTheDocument();

    unmount();
    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('A good day');
    expect(await field('What went well (optional)')).toHaveValue('Woke up early');
  });

  test('saving a day that has an entry shows it first and updates it', async () => {
    const api = diaryApi([saved]);
    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('A good day');
    await type('Looking back on the day', 'A rewritten day');
    press('Save');
    await flush();
    expect(api.writes).toHaveLength(1);
    expect(await field('Looking back on the day')).toHaveValue('A rewritten day');
    expect(await field('What went well (optional)')).toHaveValue('Woke up early');
  });

  test('a rejected or failed save shows the English error and keeps the text', async () => {
    const api = diaryApi();
    render(<Diary />);
    await field('Looking back on the day');
    press('Save');
    await flush();
    expect(getLive('alert')).toHaveTextContent('Enter the diary entry');

    await type('Looking back on the day', 'Text that must stay');
    api.failNextSave();
    press('Save');
    await flush();
    expect(getLive('alert')).toHaveTextContent('A server error occurred');
    expect(await field('Looking back on the day')).toHaveValue('Text that must stay');
    expect(screen.getByText('You have unsaved changes')).toBeInTheDocument();
  });

  test('text over the limit is not cut: the count warns and the server rejects it', async () => {
    const api = diaryApi();
    render(<Diary />);
    const body = await field('Looking back on the day');
    expect(body).not.toHaveAttribute('maxlength');
    const tooLong = 'a'.repeat(5001);
    await type('Looking back on the day', tooLong);
    expect(screen.getByText(/^5001\/5000/)).toBeInTheDocument();
    press('Save');
    await flush();
    expect(api.writes).toHaveLength(1);
    expect(getLive('alert')).toHaveTextContent('The diary entry must be 5000 characters or fewer');
    expect(await field('Looking back on the day')).toHaveValue(tooLong);
  });

  test('a save result appears beside the save button, a blocked move beside the date buttons', async () => {
    diaryApi();
    render(<Diary />);
    const form = (await field('Looking back on the day')).closest('form')!;
    press('Save');
    await flush();
    expect(form).toContainElement(getLive('alert'));
    await type('Looking back on the day', 'Not saved yet');
    press('Previous day');
    await flush();
    expect(form).not.toContainElement(getLive('alert'));
  });

  test('while a day is loading the form is locked and a slow older answer is ignored', async () => {
    const api = diaryApi([saved]);
    render(<Diary />);
    await field('Looking back on the day');
    press('Previous day');
    await screen.findByRole('heading', { level: 2, name: 'Oct 21, 2026' });
    api.holdNextLoad();
    press('Previous day');
    await flush();
    expect(await field('Looking back on the day')).toHaveAttribute('readonly');
    press('Save');
    await flush();
    expect(api.writes).toEqual([]);

    press('Go to today');
    await flush();
    expect(await field('Looking back on the day')).not.toHaveAttribute('readonly');
    api.releaseLoad();
    await flush();
    expect(
      screen.getByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
    ).toBeVisible();
    expect(await field('Looking back on the day')).toHaveValue('A good day');
  });

  test('while saving the form is locked and the date stays', async () => {
    const api = diaryApi();
    render(<Diary />);
    await type('Looking back on the day', 'Text being saved');
    api.holdNextSave();
    press('Save');
    await flush();
    expect(await field('Looking back on the day')).toHaveAttribute('readonly');
    press('Previous day');
    await flush();
    expect(
      screen.getByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
    ).toBeVisible();
    api.releaseSave();
    await flush();
    expect(api.writes).toHaveLength(1);
    expect(await field('Looking back on the day')).toHaveValue('Text being saved');
    expect(await field('Looking back on the day')).not.toHaveAttribute('readonly');
  });

  test('a failed first load offers a retry', async () => {
    const api = diaryApi();
    api.failNextLoad();
    render(<Diary />);
    expect(await findLive('alert')).toHaveTextContent('A server error occurred');
    press('Try again');
    expect(await field('Looking back on the day')).toBeInTheDocument();
  });

  test('the first load shows a named busy region, and saving shows a spinner on the button', async () => {
    const api = diaryApi();
    api.holdNextLoad();
    render(<Diary />);
    expect(screen.getByRole('status', { name: 'Loading diary' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
    api.releaseLoad();
    await type('Looking back on the day', 'Text being saved');
    api.holdNextSave();
    press('Save');
    await flush();
    expect(
      within(screen.getByRole('button', { name: /Save/ })).getByRole('status', {
        name: 'Saving',
      }),
    ).toBeInTheDocument();
    api.releaseSave();
    await flush();
    expect(screen.queryByRole('status', { name: 'Saving' })).not.toBeInTheDocument();
  });
});

describe('moving between days', () => {
  test('the page being shown again does not overwrite what is being typed', async () => {
    diaryApi([{ ...saved, date: today }]);
    render(<Diary />);
    await type('Looking back on the day', 'Typed since loading');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await tick();
      await tick();
    });
    expect(await field('Looking back on the day')).toHaveValue('Typed since loading');
  });

  test('a past day can be opened and written, and each day keeps its own entry', async () => {
    const api = diaryApi([saved]);
    render(<Diary />);
    await field('Looking back on the day');
    press('Previous day');
    expect(await screen.findByRole('heading', { level: 2, name: 'Oct 21, 2026' })).toBeVisible();
    expect(await field('Looking back on the day')).toHaveValue('');
    await type('Looking back on the day', "Yesterday's diary");
    press('Save');
    await flush();
    expect(api.writes.at(-1)?.path).toBe('/api/diary/2026-10-21');

    press('Go to today');
    await screen.findByRole('heading', { level: 2, name: `Today (${formatDate(today)})` });
    expect(await field('Looking back on the day')).toHaveValue('A good day');
    press('Previous day');
    await screen.findByRole('heading', { level: 2, name: 'Oct 21, 2026' });
    press('Next day');
    await screen.findByRole('heading', { level: 2, name: `Today (${formatDate(today)})` });
    expect(await field('Looking back on the day')).toHaveValue('A good day');
  });

  test('unsaved text blocks moving to another day until it is saved', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', 'Not saved yet');
    press('Previous day');
    await flush();
    expect(getLive('alert')).toHaveTextContent('You have unsaved changes');
    expect(
      screen.getByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
    ).toBeVisible();
    expect(await field('Looking back on the day')).toHaveValue('Not saved yet');

    press('Save');
    await flush();
    press('Previous day');
    expect(await screen.findByRole('heading', { level: 2, name: 'Oct 21, 2026' })).toBeVisible();
    expect(queryLive('alert')).toBeNull();
  });

  test('a failed move can be retried with the same button', async () => {
    const api = diaryApi();
    render(<Diary />);
    await field('Looking back on the day');
    api.failNextLoad();
    press('Previous day');
    await flush();
    expect(getLive('alert')).toHaveTextContent('A server error occurred');
    press('Previous day');
    expect(await screen.findByRole('heading', { level: 2, name: 'Oct 21, 2026' })).toBeVisible();
    await waitFor(() => expect(queryLive('alert')).toBeNull());
  });
});

describe('a refused save', () => {
  test('an empty body is marked and takes focus when saving fails, until it is typed in', async () => {
    diaryApi();
    render(<Diary />);
    const body = await field('Looking back on the day');
    expect(body).not.toHaveAttribute('aria-invalid');
    // What a screen reader finds at the moment focus arrives.
    let onArrival = '';
    body.addEventListener('focus', () => {
      onArrival = `${String(body.hasAttribute('readonly'))} ${String(body.getAttribute('aria-invalid'))}`;
    });
    press('Save');
    await flush();
    expect(getLive('alert')).toHaveTextContent('Enter the diary entry');
    expect(body).toHaveFocus();
    expect(onArrival).toBe('false true');
    expect(body).toHaveAttribute('aria-invalid', 'true');
    await type('Looking back on the day', 'Just wrote');
    expect(body).not.toHaveAttribute('aria-invalid');
  });

  test('a note the server names is marked and takes focus, not the body', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', 'A fine day');
    await type('What went well (optional)', 'x'.repeat(1001));
    press('Save');
    await flush();
    expect(getLive('alert')).toHaveTextContent('Good points must be 1000 characters or fewer');
    const note = await field('What went well (optional)');
    expect(note).toHaveFocus();
    expect(note).toHaveAttribute('aria-invalid', 'true');
    expect(await field('Looking back on the day')).not.toHaveAttribute('aria-invalid');
  });

  test('a 400 that names no field shows its message and marks nothing', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', 'A fine day');
    await type('What could be better (optional)', 'x'.repeat(1001));
    const save = screen.getByRole('button', { name: 'Save' });
    save.focus();
    press('Save');
    await flush();
    expect(getLive('alert')).toHaveTextContent('Regrets must be 1000 characters or fewer');
    // The server named no field. Only the note that is over its own limit is marked, by the kit Textarea.
    const regrets = await field('What could be better (optional)');
    for (const textbox of screen.getAllByRole('textbox')) {
      if (textbox !== regrets) expect(textbox).not.toHaveAttribute('aria-invalid');
    }
    expect(save).toHaveFocus();
  });

  test("a body over the limit is marked too, but a server failure is not the body's fault", async () => {
    const api = diaryApi();
    render(<Diary />);
    const body = await field('Looking back on the day');
    await type('Looking back on the day', 'a'.repeat(5001));
    press('Save');
    await flush();
    expect(body).toHaveAttribute('aria-invalid', 'true');

    await type('Looking back on the day', 'Fine text');
    api.failNextSave();
    const save = screen.getByRole('button', { name: 'Save' });
    save.focus();
    press('Save');
    await flush();
    expect(body).not.toHaveAttribute('aria-invalid');
    expect(save).toHaveFocus();
  });

  test('a refused body is marked but does not take focus once the user has moved on', async () => {
    const api = diaryApi();
    render(<Diary />);
    const body = await field('Looking back on the day');
    screen.getByRole('button', { name: 'Save' }).focus();
    api.holdNextSave();
    press('Save');
    await flush();
    const note = await field('What went well (optional)');
    note.focus();
    api.releaseSave();
    await flush();
    expect(body).toHaveAttribute('aria-invalid', 'true');
    expect(note).toHaveFocus();
  });
});

describe('the unsaved draft', () => {
  test('text left unsaved comes back with a notice, and is not saved on its own', async () => {
    const api = diaryApi();
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', 'Half-written text');
    await type('What went well (optional)', 'Note');
    unmount();

    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('Half-written text');
    expect(await field('What went well (optional)')).toHaveValue('Note');
    expect(getLive('status')).toHaveTextContent('Restored an unsaved draft');
    expect(screen.getByText('You have unsaved changes')).toBeInTheDocument();
    expect(api.writes).toEqual([]);

    press('Save');
    await flush();
    expect(api.writes.at(-1)?.body['body']).toBe('Half-written text');
    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  test('a saved diary leaves no draft and no notice behind', async () => {
    diaryApi();
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', 'Text to save');
    press('Save');
    await flush();
    unmount();

    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('Text to save');
    expect(queryLive('status')).toBeNull();
    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  test('a failed save keeps the draft', async () => {
    const api = diaryApi();
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', 'Text to keep');
    api.failNextSave();
    press('Save');
    await flush();
    unmount();

    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('Text to keep');
  });

  test('leaving while a save is under way does not bring the text back as unsaved', async () => {
    const api = diaryApi();
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', '  Text left while saving ');
    api.holdNextSave();
    press('Save');
    await flush();
    unmount();
    api.releaseSave();
    await flush();

    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('Text left while saving');
    expect(screen.queryByText('You have unsaved changes')).not.toBeInTheDocument();
  });

  test('a draft from an earlier day opens that day, not an empty today', async () => {
    diaryApi();
    seedDraft('2026-10-20', 'Text from two days ago');
    render(<Diary />);
    expect(await screen.findByRole('heading', { level: 2, name: 'Oct 20, 2026' })).toBeVisible();
    expect(await field('Looking back on the day')).toHaveValue('Text from two days ago');
    press('Go to today');
    await flush();
    expect(getLive('alert')).toHaveTextContent('Save or discard them');
    expect(screen.getByRole('heading', { level: 2, name: 'Oct 20, 2026' })).toBeVisible();
  });

  test('a draft older than a save made elsewhere keeps saying so on every visit', async () => {
    diaryApi([saved]);
    seedDraft(today, 'Older text', { ...empty, body: 'Even older text' });
    const { unmount } = render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('Older text');
    expect(getLive('status')).toHaveTextContent('The saved entry changed in the meantime');
    await flush();
    unmount();

    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('Older text');
    expect(getLive('status')).toHaveTextContent('The saved entry changed in the meantime');
  });

  test('an answer to an earlier save does not erase text written since', async () => {
    const api = diaryApi();
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', 'Text written first');
    api.holdNextSave();
    press('Save');
    await flush();
    unmount();

    render(<Diary />);
    await type('Looking back on the day', 'Text continued');
    await flush();
    api.releaseSave();
    await flush();
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toMatchObject({
      form: { body: 'Text continued' },
    });
  });

  test('spaces alone leave no draft, so they cannot reopen an old day', async () => {
    diaryApi([saved]);
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', 'A good day ');
    await flush();
    expect(localStorage.getItem(draftKey)).toBeNull();
    unmount();

    seedDraft('2026-10-20', '   ');
    render(<Diary />);
    expect(
      await screen.findByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
    ).toBeVisible();
    expect(localStorage.getItem(draftKey)).toBeNull();
    expect(queryLive('status')).toBeNull();
  });

  test('a draft for a day the server refuses opens today instead of failing forever', async () => {
    diaryApi();
    seedDraft('1999-01-01', 'Text for a day that cannot be opened');
    render(<Diary />);
    expect(
      await screen.findByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
    ).toBeVisible();
    expect(getLive('alert')).toHaveTextContent('Jan 1, 1999 cannot be opened');
    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  test('typing again takes back a discard that was about to be confirmed', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', 'Text to maybe discard');
    press('Discard');
    await type('Looking back on the day', 'Text still being written');
    expect(screen.queryByRole('button', { name: 'Confirm discard' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Discard' })).toBeInTheDocument();
  });

  test('a draft matching what is saved restores nothing', async () => {
    diaryApi([saved]);
    localStorage.setItem(
      draftKey,
      draftJson({ date: today, form: { body: saved.body, goodNote: saved.goodNote ?? '' } }),
    );
    render(<Diary />);
    await field('Looking back on the day');
    await flush();
    expect(queryLive('status')).toBeNull();
    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  test.each([
    ['broken JSON', '{'],
    ['the wrong shape', JSON.stringify({ date: today, form: { body: 1 }, base: empty })],
    ['a bad date', JSON.stringify({ date: '../x', form: empty, base: empty })],
  ])('a stored draft with %s is ignored', async (_name, stored) => {
    diaryApi();
    localStorage.setItem(draftKey, stored);
    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('');
    expect(
      screen.getByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
    ).toBeVisible();
  });

  test('unsaved text can be discarded after confirming, back to what is saved', async () => {
    diaryApi([saved]);
    const { unmount } = render(<Diary />);
    await field('Looking back on the day');
    expect(screen.queryByRole('button', { name: 'Discard' })).not.toBeInTheDocument();
    await type('Looking back on the day', 'Text to discard');

    press('Discard');
    expect(screen.getByRole('button', { name: 'Confirm discard' })).toHaveFocus();
    press('Cancel');
    expect(screen.getByRole('button', { name: 'Discard' })).toHaveFocus();
    expect(await field('Looking back on the day')).toHaveValue('Text to discard');

    press('Discard');
    press('Confirm discard');
    expect(await field('Looking back on the day')).toHaveValue('A good day');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
    expect(getLive('status')).toHaveTextContent('Discarded the unsaved changes');
    unmount();

    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('A good day');
    expect(queryLive('status')).toBeNull();
  });

  test('closing the tab warns only when the draft could not be kept', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', 'Text that is stored');
    await flush();
    expect(leaving()).toBe(false);

    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await type('Looking back on the day', 'Text that is not stored');
    await flush();
    expect(screen.getByText(/not saved as a draft, so leaving will lose them/)).toBeInTheDocument();
    expect(leaving()).toBe(true);

    vi.mocked(Storage.prototype.setItem).mockRestore();
    press('Discard');
    press('Confirm discard');
    await flush();
    expect(leaving()).toBe(false);
  });

  test('text taken back to what is saved clears this tab\u2019s own draft', async () => {
    diaryApi([saved]);
    render(<Diary />);
    await type('Looking back on the day', 'Briefly written text');
    await flush();
    expect(localStorage.getItem(draftKey)).not.toBeNull();
    await type('Looking back on the day', saved.body);
    await flush();
    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  test('a restored draft that cannot be stored again is still cleared when discarded', async () => {
    diaryApi();
    seedDraft(today, 'Restored text');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'QuotaExceededError');
    });
    const { unmount } = render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('Restored text');
    await flush();
    press('Discard');
    press('Confirm discard');
    await flush();
    expect(localStorage.getItem(draftKey)).toBeNull();
    unmount();
    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('');
  });

  test('moving to a day whose draft matches what is saved clears that draft', async () => {
    const yesterday = '2026-10-21';
    diaryApi([{ ...saved, date: yesterday }]);
    render(<Diary />);
    await field('Looking back on the day');
    await flush();
    seedDraft(yesterday, saved.body);
    localStorage.setItem(
      draftKey,
      draftJson({ date: yesterday, form: { body: saved.body, goodNote: saved.goodNote ?? '' } }),
    );
    press('Previous day');
    await screen.findByRole('heading', { level: 2, name: formatDate(yesterday) });
    expect(localStorage.getItem(draftKey)).toBeNull();
  });
});

describe('a draft shared with other tabs', () => {
  test('when another tab takes the draft, this tab warns until its next keystroke takes it back', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', "This tab's text");
    await flush();
    expect(leaving()).toBe(false);

    const theirs = draftJson({ date: '2026-10-20', form: { body: 'Other tab' } });
    localStorage.setItem(draftKey, theirs);
    otherTab(theirs);
    expect(screen.getByText(/not saved as a draft, so leaving will lose them/)).toBeInTheDocument();
    expect(leaving()).toBe(true);

    await type('Looking back on the day', "This tab's text more");
    await flush();
    expect(screen.queryByText(/not saved as a draft/)).not.toBeInTheDocument();
    expect(leaving()).toBe(false);
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toMatchObject({
      form: { body: "This tab's text more" },
    });
  });

  test('when another tab clears the draft, this tab puts its own back', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', "This tab's text");
    await flush();
    localStorage.removeItem(draftKey);
    otherTab(null);
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toMatchObject({
      form: { body: "This tab's text" },
    });
    expect(leaving()).toBe(false);
  });

  test('another tab changing the draft means nothing to a tab with no unsaved text', async () => {
    diaryApi();
    render(<Diary />);
    await field('Looking back on the day');
    otherTab(null);
    await flush();
    expect(localStorage.getItem(draftKey)).toBeNull();
    otherTab(draftJson({ form: { body: 'Other tab' } }));
    await flush();
    expect(leaving()).toBe(false);
    expect(screen.queryByText(/not saved as a draft/)).not.toBeInTheDocument();
  });

  test("discarding or saving in a warned tab leaves the other tab's draft alone", async () => {
    diaryApi();
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', "This tab's text");
    await flush();
    localStorage.setItem(draftKey, theirDraft);
    otherTab(theirDraft);
    press('Discard');
    press('Confirm discard');
    await flush();
    expect(localStorage.getItem(draftKey)).toBe(theirDraft);

    await type('Looking back on the day', 'Rewritten text');
    await flush();
    localStorage.setItem(draftKey, theirDraft);
    otherTab(theirDraft);
    press('Save');
    await flush();
    expect(localStorage.getItem(draftKey)).toBe(theirDraft);
    unmount();
  });

  test('after a warning passes, this tab clears its own draft as usual', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', "This tab's text");
    await flush();
    localStorage.setItem(draftKey, theirDraft);
    otherTab(theirDraft);
    await type('Looking back on the day', 'Recovered text');
    await flush();
    press('Save');
    await flush();
    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  test('clearing all of the storage counts as clearing the draft', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', "This tab's text");
    await flush();
    localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }));
    });
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toMatchObject({
      form: { body: "This tab's text" },
    });
  });

  test('putting the draft back keeps its first base, so a save elsewhere still shows', async () => {
    diaryApi([saved]);
    seedDraft(today, 'Older text', { ...empty, body: 'Even older text' });
    render(<Diary />);
    await field('Looking back on the day');
    await flush();
    localStorage.removeItem(draftKey);
    otherTab(null);
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toMatchObject({
      base: { body: 'Even older text' },
    });
  });

  test('a storage event for something else is ignored', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', "This tab's text");
    await flush();
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'theme', newValue: 'dark' }));
    });
    expect(leaving()).toBe(false);
  });

  test('text discarded after its draft was put back does not return', async () => {
    diaryApi();
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', 'Text to discard');
    await flush();
    localStorage.setItem(draftKey, theirDraft);
    otherTab(theirDraft);
    localStorage.removeItem(draftKey);
    otherTab(null);
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toMatchObject({
      form: { body: 'Text to discard' },
    });
    press('Discard');
    press('Confirm discard');
    await flush();
    expect(localStorage.getItem(draftKey)).toBeNull();
    unmount();
    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue('');
  });

  test('taking the draft back keeps the first base of this text', async () => {
    diaryApi([saved]);
    seedDraft(today, 'Older text', { ...empty, body: 'Even older text' });
    render(<Diary />);
    await field('Looking back on the day');
    await flush();
    const other = draftJson({ date: '2026-10-20', form: { body: 'Other day' } });
    localStorage.setItem(draftKey, other);
    otherTab(other);
    await type('Looking back on the day', 'Text continued');
    await flush();
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toMatchObject({
      base: { body: 'Even older text' },
    });
  });

  test('saving, then typing with another tab\u2019s draft stored, gives no false warning of a change', async () => {
    diaryApi();
    const { unmount } = render(<Diary />);
    await type('Looking back on the day', "This tab's text");
    await flush();
    localStorage.setItem(draftKey, theirDraft);
    otherTab(theirDraft);
    press('Save');
    await flush();
    expect(localStorage.getItem(draftKey)).toBe(theirDraft);
    await type('Looking back on the day', "This tab's text more");
    await flush();
    unmount();
    render(<Diary />);
    expect(await field('Looking back on the day')).toHaveValue("This tab's text more");
    expect(getLive('status')).toHaveTextContent('Save it to keep it in your records');
  });

  test('typing over what this tab loaded keeps that as the base, whatever another tab stored', async () => {
    diaryApi([saved]);
    render(<Diary />);
    await field('Looking back on the day');
    localStorage.setItem(
      draftKey,
      draftJson({ form: { body: 'Other tab' }, base: { ...empty, body: 'Other base' } }),
    );
    await type('Looking back on the day', "This tab's text");
    await flush();
    expect(JSON.parse(localStorage.getItem(draftKey)!)).toMatchObject({
      base: { body: saved.body },
    });
  });

  test('an event older than this tab\u2019s own write is not a warning', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', "This tab's text");
    await flush();
    // The event says another tab wrote, but what is stored now is this tab's.
    otherTab(theirDraft);
    await flush();
    expect(leaving()).toBe(false);
    press('Discard');
    press('Confirm discard');
    await flush();
    expect(localStorage.getItem(draftKey)).toBeNull();
  });

  test('a tab with nothing unsaved leaves another tab\u2019s draft alone', async () => {
    diaryApi([saved]);
    render(<Diary />);
    await field('Looking back on the day');
    await flush();
    // Another tab, since closed, left its text here.
    localStorage.setItem(draftKey, theirDraft);
    press('Save');
    await flush();
    expect(localStorage.getItem(draftKey)).toBe(theirDraft);
    // Spaces alone are nothing unsaved either.
    await type('Looking back on the day', `${saved.body} `);
    await flush();
    expect(localStorage.getItem(draftKey)).toBe(theirDraft);
  });
});

describe('keyboard focus', () => {
  test('moving to another day puts focus on its date', async () => {
    diaryApi();
    render(<Diary />);
    await field('Looking back on the day');
    screen.getByRole('button', { name: 'Previous day' }).focus();
    press('Previous day');
    await flush();
    expect(screen.getByRole('heading', { level: 2, name: 'Oct 21, 2026' })).toHaveFocus();
    screen.getByRole('button', { name: 'Go to today' }).focus();
    press('Go to today');
    await flush();
    expect(
      screen.getByRole('heading', { level: 2, name: `Today (${formatDate(today)})` }),
    ).toHaveFocus();
  });

  test('a blocked move leaves focus and date where they are', async () => {
    diaryApi();
    render(<Diary />);
    await type('Looking back on the day', 'Not saved yet');
    const previous = screen.getByRole('button', { name: 'Previous day' });
    previous.focus();
    press('Previous day');
    await flush();
    expect(previous).toHaveFocus();
  });

  test('after a retry succeeds, focus is on the page rather than lost', async () => {
    const api = diaryApi();
    api.failNextLoad();
    render(
      <section aria-labelledby="page">
        <h1 id="page">Diary</h1>
        <Diary />
      </section>,
    );
    const retry = await screen.findByRole('button', { name: 'Try again' });
    retry.focus();
    fireEvent.click(retry);
    await field('Looking back on the day');
    expect(screen.getByRole('region', { name: 'Diary' })).toHaveFocus();
  });
});

describe('the date changes while the page is open (#537)', () => {
  const tomorrow = '2026-10-23';
  // The page is shown again after midnight.
  const showAgain = async () => {
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await flush();
    await flush();
  };
  const body = () => screen.getByLabelText('Looking back on the day');

  test('with nothing unsaved the page opens the new day', async () => {
    const api = diaryApi([
      { date: today, body: 'Yesterday', goodNote: null, regretNote: null, tomorrowNote: null },
    ]);
    render(<Diary />);
    await flush();
    expect(body()).toHaveValue('Yesterday');
    api.setToday(tomorrow);
    await showAgain();
    expect(screen.getByRole('heading', { name: 'Today (Oct 23, 2026)' })).toBeVisible();
    expect(body()).toHaveValue('');
    fireEvent.change(body(), { target: { value: 'New day' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(must(api.writes[0]).path).toBe(`/api/diary/${tomorrow}`);
  });

  test('unsaved text stays with its day, and the page offers the way to today', async () => {
    const api = diaryApi();
    render(<Diary />);
    await flush();
    fireEvent.change(body(), { target: { value: 'Late thoughts' } });
    api.setToday(tomorrow);
    await showAgain();
    expect(body()).toHaveValue('Late thoughts');
    expect(screen.queryByRole('heading', { name: /^Today/ })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /Oct 22, 2026/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Next day' })).toBeEnabled();
    // It is still saved to the day it was written for.
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await flush();
    expect(must(api.writes[0]).path).toBe(`/api/diary/${today}`);
    fireEvent.click(screen.getByRole('button', { name: 'Go to today' }));
    await flush();
    expect(screen.getByRole('heading', { name: 'Today (Oct 23, 2026)' })).toBeVisible();
    expect(body()).toHaveValue('');
  });

  test('an earlier day that is open stays open, with the buttons of the new date', async () => {
    const api = diaryApi();
    render(<Diary />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    await flush();
    api.setToday(tomorrow);
    await showAgain();
    expect(screen.getByRole('heading', { name: /Oct 21, 2026/ })).toBeVisible();
    // Oct 22 is no longer today, so it is opened by its date.
    fireEvent.click(screen.getByRole('button', { name: 'Next day' }));
    await flush();
    expect(screen.getByRole('heading', { name: /^(?!Today).*Oct 22, 2026/ })).toBeVisible();
  });
});

describe('the day in the address (#545)', () => {
  const entry = (date: string, body: string): Entry => ({
    date,
    body,
    goodNote: null,
    regretNote: null,
    tomorrowNote: null,
  });
  function Address() {
    const { pathname, search } = useLocation();
    return <p data-testid="address">{pathname + search}</p>;
  }
  const open = async (address: string) => {
    render(
      <>
        <Diary />
        <Address />
        <Link to="/diary?date=2026-09-01">September</Link>
        <Link to="/diary?date=2026-09-30">Last of September</Link>
      </>,
      address,
    );
    await screen.findByLabelText('Looking back on the day');
    await flush();
  };
  const address = () => screen.getByTestId('address').textContent;
  const text = () => screen.getByLabelText('Looking back on the day');
  const store = (date: string, body: string) => {
    const form = { goodNote: '', regretNote: '', tomorrowNote: '', mood: null, energy: null };
    localStorage.setItem(
      storedDraftKey,
      JSON.stringify({ date, form: { ...form, body }, base: { ...form, body: '' } }),
    );
  };

  test('?date= opens that day, and the address follows the day on screen', async () => {
    diaryApi([entry('2026-10-01', 'First of October')]);
    await open('/diary?date=2026-10-01');
    expect(text()).toHaveValue('First of October');
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    await flush();
    expect(screen.getByRole('form', { name: 'Diary for Sep 30, 2026' })).toBeInTheDocument();
    expect(address()).toBe('/diary?date=2026-09-30');
    fireEvent.click(screen.getByRole('button', { name: 'Go to today' }));
    await flush();
    expect(address()).toBe('/diary');
  });

  test.each(['?date=nope', '?date=2026-02-30', '?date=2999-01-01', '?date=1999-12-31'])(
    '%s opens today',
    async (search) => {
      diaryApi();
      await open(`/diary${search}`);
      expect(
        screen.getByRole('form', { name: `Diary for ${formatDate(today)}` }),
      ).toBeInTheDocument();
    },
  );

  test('a day typed in the date field opens; a day to come does not', async () => {
    diaryApi([entry('2026-10-01', 'First of October')]);
    await open('/diary');
    const field = screen.getByRole('textbox', { name: 'Go to date' });
    expect(field).toHaveValue(today);
    fireEvent.change(field, { target: { value: '2026-10-23' } });
    expect(field).toBeInvalid();
    fireEvent.blur(field);
    expect(field).toHaveValue(today);
    fireEvent.change(field, { target: { value: '2026-10-01' } });
    await flush();
    expect(text()).toHaveValue('First of October');
    expect(address()).toBe('/diary?date=2026-10-01');
  });

  test('a link to another day opens it, but not over unsaved text', async () => {
    diaryApi([entry('2026-09-01', 'September first')]);
    await open('/diary?date=2026-10-01');
    fireEvent.change(text(), { target: { value: 'Not saved yet' } });
    fireEvent.click(screen.getByRole('link', { name: 'September' }));
    await flush();
    expect(text()).toHaveValue('Not saved yet');
    expect(address()).toBe('/diary?date=2026-10-01');
    expect(getLive('alert')).toHaveTextContent('You have unsaved changes');

    fireEvent.change(text(), { target: { value: '' } });
    fireEvent.click(screen.getByRole('link', { name: 'September' }));
    await flush();
    expect(text()).toHaveValue('September first');
    expect(address()).toBe('/diary?date=2026-09-01');
  });

  test('links open their day also after the date buttons were used', async () => {
    diaryApi();
    await open('/diary?date=2026-10-01');
    const follow = async (name: string, day: string) => {
      fireEvent.click(screen.getByRole('link', { name }));
      await flush();
      expect(address()).toBe(`/diary?date=${day}`);
      expect(screen.getByRole('form')).toHaveAccessibleName(`Diary for ${formatDate(day)}`);
    };
    fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
    await flush();
    expect(address()).toBe('/diary?date=2026-09-30');
    await follow('September', '2026-09-01');
    await follow('Last of September', '2026-09-30');
  });

  test('an unsaved draft of another day comes before the day in the address', async () => {
    diaryApi([entry('2026-10-01', 'First of October')]);
    store('2026-10-20', 'Half written');
    await open('/diary?date=2026-10-01');
    expect(text()).toHaveValue('Half written');
    expect(address()).toBe('/diary?date=2026-10-20');
    expect(getLive('status')).toHaveTextContent('Save or discard it before opening Oct 1, 2026');
    expect(localStorage.getItem(storedDraftKey)).toContain('Half written');
  });

  test('a draft with nothing left to restore gives way to the day in the address', async () => {
    diaryApi([entry('2026-10-01', 'First of October'), entry('2026-10-20', 'Already saved')]);
    store('2026-10-20', 'Already saved');
    await open('/diary?date=2026-10-01');
    await flush();
    expect(text()).toHaveValue('First of October');
    expect(address()).toBe('/diary?date=2026-10-01');
    expect(localStorage.getItem(storedDraftKey)).toBeNull();
  });
});
