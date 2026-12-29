import type { ReactElement } from 'react';
import { type InitialEntry, MemoryRouter, Route, Routes } from 'react-router';

import { GuardedNavigation } from '../guarded-navigation';
import { render } from './render';

/** `ui` in a router set up as in the app, which leave guards need. `/elsewhere` is another page to leave for. */
export const inRouter = (ui: ReactElement, entry: InitialEntry = '/') => (
  <MemoryRouter initialEntries={[entry]}>
    <GuardedNavigation>
      <Routes>
        <Route path="/elsewhere" element={<p>Elsewhere page</p>} />
        <Route path="*" element={ui} />
      </Routes>
    </GuardedNavigation>
  </MemoryRouter>
);

export const renderInRouter = (ui: ReactElement, entry?: InitialEntry) =>
  render(inRouter(ui, entry));
