import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { BrowserRouter, Link, Route, Routes, useNavigate } from 'react-router';
import { afterEach, expect, test } from 'vitest';

import { GuardedNavigation } from './guarded-navigation';
import { LeaveDialog } from './leave-dialog';
import { useLeaveGuard } from './leave-guard';

// A page with unsaved input that asks before it is left. It runs on the real browser history
// (BrowserRouter on jsdom), because the guard steps through that history.
function Page() {
  const [dirty, setDirty] = useState(false);
  const guard = useLeaveGuard(dirty);
  const navigate = useNavigate();
  return (
    <div>
      <button type="button" onClick={() => setDirty(true)}>
        Type
      </button>
      <button type="button" onClick={() => setDirty(false)}>
        Save
      </button>
      <Link to="/elsewhere">Elsewhere</Link>
      <button type="button" onClick={() => void navigate('/elsewhere')}>
        Search result
      </button>
      <LeaveDialog guard={guard} />
    </div>
  );
}

function Previous() {
  return (
    <div>
      <p>Previous page</p>
      <Link to="/cur">Open the page</Link>
    </div>
  );
}

// The history is [/prev, /cur], made by the router as in the app; the page under test is /cur.
async function app() {
  window.history.replaceState(null, '', '/prev');
  render(
    <BrowserRouter>
      <GuardedNavigation>
        <Routes>
          <Route path="/prev" element={<Previous />} />
          <Route path="/cur" element={<Page />} />
          <Route path="/elsewhere" element={<p>Elsewhere page</p>} />
        </Routes>
      </GuardedNavigation>
    </BrowserRouter>,
  );
  fireEvent.click(screen.getByRole('link', { name: 'Open the page' }));
  await screen.findByRole('button', { name: 'Type' });
}

const path = () => window.location.pathname;
const back = () => window.history.back();
const dialog = () => screen.findByRole('dialog', { name: 'Leave without saving?' });
// History steps finish on a later tick.
const settled = (expected: string) => waitFor(() => expect(path()).toBe(expected));

afterEach(() => window.history.replaceState(null, '', '/'));

test('back asks while input is unsaved; staying keeps the page and the input, and back asks again', async () => {
  await app();
  fireEvent.click(screen.getByRole('button', { name: 'Type' }));
  back();
  const first = await dialog();
  await settled('/cur');
  fireEvent.click(within(first).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(path()).toBe('/cur');
  back();
  expect(await dialog()).toBeInTheDocument();
  await settled('/cur');
});

test('leaving on back goes to the previous page, not to a copy of this one', async () => {
  await app();
  fireEvent.click(screen.getByRole('button', { name: 'Type' }));
  back();
  const ask = await dialog();
  await settled('/cur');
  fireEvent.click(within(ask).getByRole('button', { name: 'Leave' }));
  await settled('/prev');
  expect(await screen.findByText('Previous page')).toBeInTheDocument();
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('forward after leaving does not ask again', async () => {
  await app();
  fireEvent.click(screen.getByRole('button', { name: 'Type' }));
  back();
  fireEvent.click(within(await dialog()).getByRole('button', { name: 'Leave' }));
  await settled('/prev');
  window.history.forward();
  await settled('/cur');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('after the input is saved, back goes straight to the previous page with no extra step and no question', async () => {
  await app();
  fireEvent.click(screen.getByRole('button', { name: 'Type' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  // Taking the guard entry away is a history step of its own.
  await new Promise((resolve) => setTimeout(resolve, 50));
  back();
  await settled('/prev');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('with nothing typed, back is not touched', async () => {
  await app();
  back();
  await settled('/prev');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('a link asks first, and back from there comes to this page once', async () => {
  await app();
  fireEvent.click(screen.getByRole('button', { name: 'Type' }));
  fireEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
  fireEvent.click(within(await dialog()).getByRole('button', { name: 'Leave' }));
  expect(await screen.findByText('Elsewhere page')).toBeInTheDocument();
  expect(path()).toBe('/elsewhere');
  back();
  await settled('/cur');
  back();
  await settled('/prev');
});

test('navigation from code asks first, and the chosen page stays open after Leave (#535)', async () => {
  await app();
  fireEvent.click(screen.getByRole('button', { name: 'Type' }));
  fireEvent.click(screen.getByRole('button', { name: 'Search result' }));
  const ask = await dialog();
  expect(path()).toBe('/cur');
  fireEvent.click(within(ask).getByRole('button', { name: 'Leave' }));
  expect(await screen.findByText('Elsewhere page')).toBeInTheDocument();
  // The guard used to step back from here on a later tick.
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(path()).toBe('/elsewhere');
  expect(screen.getByText('Elsewhere page')).toBeInTheDocument();
});

test('a page opened past the guard stays open: the cleanup steps back only from its own entry (#535)', async () => {
  await app();
  fireEvent.click(screen.getByRole('button', { name: 'Type' }));
  // What the router does for a navigation nothing held back.
  window.history.pushState({ idx: 9 }, '', '/elsewhere');
  fireEvent.click(screen.getByRole('button', { name: 'Save' }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(path()).toBe('/elsewhere');
});
