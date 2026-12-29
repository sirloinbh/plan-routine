import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { DailyChecklist } from './daily-checklist';
import { WeeklyRoutines } from './period-routines';
import { render } from './test/render';
import { unexpectedRequest } from './test/unexpected-request';

// #534 A typed amount or an open skip form belongs to one routine on one day.
const yesterday = '2026-10-21';
let today = '2026-10-22';

function dayApi(cadence: string) {
  today = '2026-10-22';
  const routine = { cadence, category: 'reading', sortOrder: 1, unit: 'pages', targetAmount: 20 };
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const { pathname, searchParams } = new URL(url, 'http://localhost');
      const reply = (body: unknown) =>
        Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
      if (pathname === '/api/stats/day-streak')
        return reply({ dayStreak: { current: 0, best: 0 } });
      if (pathname === '/api/routines') return reply({ routines: [] });
      if (pathname === '/api/project-links') return reply({ projects: [] });
      if (pathname !== '/api/checklist') return unexpectedRequest(init?.method ?? 'GET', url);
      const date = searchParams.get('date') ?? today;
      return reply({
        date,
        today,
        previousDate: date === yesterday ? null : yesterday,
        nextDate: date === yesterday ? today : null,
        period: { start: '2026-10-18', end: '2026-10-24' },
        remainingDays: 2,
        endsSoon: false,
        items: [
          { ...routine, id: 1, name: 'Reading', checked: true, amount: null },
          { ...routine, id: 2, name: 'Writing', checked: false, amount: null },
        ],
      });
    }),
  );
}

const amount = () => screen.getByRole('spinbutton', { name: 'Amount of Reading in pages' });
const reason = () => screen.queryByLabelText('Reason for skipping Writing (optional)');

async function typeDrafts() {
  fireEvent.change(await screen.findByRole('spinbutton'), { target: { value: '30' } });
  fireEvent.click(screen.getByRole('button', { name: 'Skip: Writing' }));
  expect(reason()).toBeInTheDocument();
  expect(amount()).toHaveValue(30);
}

test('another day starts with an empty amount and a closed skip form', async () => {
  dayApi('daily');
  render(<DailyChecklist />);
  await typeDrafts();
  fireEvent.click(screen.getByRole('button', { name: 'Previous day' }));
  await waitFor(() => expect(screen.getByRole('button', { name: 'Go to today' })).toBeVisible());
  expect(amount()).toHaveValue(null);
  expect(reason()).not.toBeInTheDocument();
});

test('a weekly list left open past midnight drops what was typed for the day before', async () => {
  dayApi('weekly');
  render(<WeeklyRoutines />);
  await typeDrafts();
  today = '2026-10-23';
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await waitFor(() => expect(amount()).toHaveValue(null));
  expect(reason()).not.toBeInTheDocument();
});
