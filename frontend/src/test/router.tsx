import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';

import { render } from './render';

/** `render` inside a router, for screens that guard leaving. `/elsewhere` is another page to leave for. */
export function renderInRouter(ui: ReactElement) {
  const router = createMemoryRouter([
    { path: '/', element: ui },
    { path: '/elsewhere', element: <p>Elsewhere page</p> },
  ]);
  return render(<RouterProvider router={router} />);
}
