# The leave guard covers navigation from code (#535)

Issue: https://github.com/sirloinbh/plan-routine/issues/535

Choosing a search result with unsaved Mandalart cells asked nothing, lost the cells and then jumped back from the chosen page.

- `frontend/src/guarded-navigation.tsx` (new, inside the router in `app.tsx`): wraps the router's navigator, which `Link` and `useNavigate` both use. While a page has unsaved input, a move to another page waits for the answer.
- `frontend/src/leave-guard.ts`: takes the waiting move. It replaces the listener that only caught clicks on links. The history entry the guard adds is marked, and the cleanup steps back only while that entry is the current one, so it can no longer jump back from another page.
- Tests of guarded screens render with the same setup as the app (`frontend/src/test/router.tsx`).

## Choice made

React Router's own blocker (`useBlocker`) needs its data router. That was built first and worked, but it added 11 KiB gzip to every first load and broke the bundle budget (186 KiB). The wrapper reads `UNSAFE_NavigationContext`, which React Router may change between versions; the package version is pinned and `leave-guard.test.tsx` fails if it does.

## Verification

- `leave-guard.test.tsx`: new tests navigate from code while unsaved (question, then no jump after Leave) and open a page past the guard (it stays open). The back, forward and link tests still pass.
- The tests of the Mandalart, review, plan, 12-week and app screens pass, with lint and typecheck. The full suite runs in CI.
- Chrome at 390x844 and 1440x900, production build with a mocked API: search and links ask on the Mandalart editor, Cancel keeps the cells, and the chosen page stays open after Leave. Forward has nowhere to go while text is unsaved, as before. The #536 checks pass too.
