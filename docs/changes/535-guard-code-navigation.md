# The leave guard covers navigation from code (#535)

Issue: https://github.com/sirloinbh/plan-routine/issues/535

Choosing a search result with unsaved Mandalart cells asked nothing, lost the cells and then jumped back from the chosen page.

- `frontend/src/app.tsx`: the app runs on React Router's data router (`createBrowserRouter` with one route) instead of `<BrowserRouter>`. The screens and their addresses are unchanged. Only this router can hold back a navigation.
- `frontend/src/leave-guard.ts`: uses the router's `useBlocker`, which covers links, back and forward, and `useNavigate`. The copied history entry, the click listener and the step back that caused the jump are gone. A reload or closing the tab still gets the browser's own prompt.
- Tests of guarded screens render in a data router (`frontend/src/test/router.tsx`).

## Verification

- `leave-guard.test.tsx`: a new test navigates from code while unsaved, and expects the question and no jump after Leave. The back, forward and link tests still pass; they now make their history through the router, because it cannot measure steps to an entry it did not make.
- `mandalart-editor`, `mandalarts`, `weekly-review`, `plan-form`, `plans`, `page-error-boundary`, `twelve-week`, `records` and `app` tests: 137 passed. Lint and typecheck pass. The full suite runs in CI.
- Chrome at 390x844 and 1440x900, production build with a mocked API: search, link and Forward ask on the Mandalart editor, Cancel keeps the cells, and the chosen page stays open after Leave. The #536 checks (Back on both reviews, the plan form) pass on the new guard too.
