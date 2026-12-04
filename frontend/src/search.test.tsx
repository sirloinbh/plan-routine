import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, expect, test, vi } from 'vitest';

import { App } from './app';
import { preloadPages } from './pages';

// The pages are lazy chunks (#401); load them once so each test sees a page the moment it navigates.
beforeAll(async () => {
  await preloadPages();
}, 60_000);

// #375: the top bar search finds this app's records and opens the screen of the one the owner picks.
afterEach(() => {
  vi.unstubAllGlobals();
});

test('a word from a saved record shows the record in the search and opens its screen', async () => {
  const asked: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      asked.push(url);
      if (url.startsWith('/api/search?')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              results: [
                {
                  title: 'Morning walk',
                  href: '/routines',
                  kind: 'content',
                  snippet: 'Routine · daily',
                },
              ],
            }),
          ),
        );
      }
      // The page the test starts on (Mandalarts) lists nothing; /api/health answers the service date.
      return Promise.resolve(new Response(JSON.stringify({ today: '2026-11-10', mandalarts: [] })));
    }),
  );
  window.history.replaceState(null, '', '/mandalarts');
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Search this app' }));
  fireEvent.change(screen.getByRole('combobox', { name: 'Search this app' }), {
    target: { value: 'walk' },
  });
  const option = await screen.findByRole('option', { name: /Morning walk/ }, { timeout: 2000 });
  expect(asked).toContain('/api/search?q=walk');
  expect(option).toHaveTextContent('Routine · daily');
  expect(screen.getByRole('group', { name: 'Content' })).toBeInTheDocument();
  fireEvent.click(option);
  expect(window.location.pathname).toBe('/routines');
});
