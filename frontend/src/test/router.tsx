import type { ReactElement } from 'react';
import { createMemoryRouter, type InitialEntry, RouterProvider } from 'react-router';

import { render } from './render';

/** `ui` in a router of the kind the app uses, which leave guards need. `/elsewhere` is another page to leave for. */
export function inRouter(ui: ReactElement, entry: InitialEntry = '/') {
  const router = createMemoryRouter(
    [
      { path: '*', element: ui },
      { path: '/elsewhere', element: <p>Elsewhere page</p> },
    ],
    { initialEntries: [entry] },
  );
  return <RouterProvider router={router} />;
}

export const renderInRouter = (ui: ReactElement, entry?: InitialEntry) =>
  render(inRouter(ui, entry));
