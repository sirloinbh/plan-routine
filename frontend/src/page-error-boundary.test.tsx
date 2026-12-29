import { fireEvent, render, screen, within } from '@testing-library/react';
import { type ComponentType, Suspense } from 'react';
import { Link, MemoryRouter, Route, Routes } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';

import { App } from './app';
import { lazyPage } from './lib/lazy-page';
import { PageErrorBoundary } from './page-error-boundary';

// In the whole app: the Plans chunk is gone, the Mandalart chunk is there.
vi.mock('./plans', () => {
  throw new Error('Failed to fetch dynamically imported module');
});
vi.mock('./mandalarts', () => ({ Mandalarts: () => <p>Mandalart list</p>, MandalartView: null }));

// React reports every caught error on the console.
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

function screens(load: () => Promise<ComponentType<object>>, onReload?: () => void) {
  const Broken = lazyPage(load);
  return render(
    <MemoryRouter initialEntries={['/other']}>
      <nav>
        <Link to="/broken">Broken</Link>
        <Link to="/other">Other</Link>
      </nav>
      <PageErrorBoundary {...(onReload && { onReload })}>
        <Suspense fallback={<p>Loading</p>}>
          <Routes>
            <Route path="/broken" element={<Broken />} />
            <Route path="/other" element={<p>Other page</p>} />
          </Routes>
        </Suspense>
      </PageErrorBoundary>
    </MemoryRouter>,
  );
}
const open = (name: string) => fireEvent.click(screen.getByRole('link', { name }));

test('a page chunk that cannot load shows an error with Reload, and is asked for only once', async () => {
  const load = vi.fn(() => Promise.reject(new Error('chunk is gone')));
  const onReload = vi.fn();
  screens(load, onReload);
  open('Broken');
  expect(await screen.findByRole('alert')).toHaveTextContent('This page could not be shown');
  expect(load).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
  expect(onReload).toHaveBeenCalledTimes(1);
});

test('another page clears the error, and opening the failed page again tries once more', async () => {
  const load = vi
    .fn<() => Promise<ComponentType<object>>>()
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValue(() => <p>Loaded now</p>);
  screens(load);
  open('Broken');
  await screen.findByRole('alert');
  open('Other');
  expect(await screen.findByText('Other page')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  open('Broken');
  expect(await screen.findByText('Loaded now')).toBeInTheDocument();
});

test('a page that fails while rendering shows the error too', async () => {
  screens(() =>
    Promise.resolve(() => {
      throw new Error('render failed');
    }),
  );
  open('Broken');
  expect(await screen.findByRole('alert')).toHaveTextContent('This page could not be shown');
});

test('in the app the menu stays usable when a page cannot load', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url === '/api/settings'
              ? {
                  settings: { timeZone: 'Asia/Seoul', weightUnit: 'kg', currency: 'KRW' },
                  saved: true,
                }
              : { today: '2026-10-26' },
          ),
        ),
      ),
    ),
  );
  window.history.replaceState(null, '', '/plans');
  render(<App />);
  expect(await screen.findByText('This page could not be shown')).toBeInTheDocument();
  const menu = screen.getByRole('navigation', { name: 'Main menu' });
  fireEvent.click(within(menu).getByRole('link', { name: 'Mandalart' }));
  expect(await screen.findByText('Mandalart list')).toBeInTheDocument();
  expect(screen.queryByText('This page could not be shown')).not.toBeInTheDocument();
  window.history.replaceState(null, '', '/');
});
