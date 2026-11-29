# Fix the problems found in the Plans and Mandalart browser check (#380)

## Purpose

A real-browser check of the new Plans and Mandalart screens on 2026-11-29 (local dev with sign-in off, 390x844 and 1440x900) found four problems that the unit tests did not catch:

- A rejected plan showed "Enter a title" at the top of the dialog, not under the Title field, and the field was not marked invalid. The API error handler never sent `fields`, and only the mocked test did.
- Each Plans tab title was an `<h2>` inside the card's `<h3>`, so React logged a nesting error on every visit.
- The Plans delete dialog put the block `Notice` inside the dialog description `<p>`, another nesting error.
- Reloading a Mandalart right after creating it opened the editor again, because the "open in edit mode" flag lives in the history state, which survives a reload.

## Changes

| File                                          | Change                                                                                                                                                                            |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/app.ts`                          | `createErrorHandler({ fields: true })`: a validation 400 also lists `fields: [{ path, message }]`; the `error` sentence is unchanged                                              |
| `backend/src/openapi.ts`, `docs/openapi.json` | `errorFields: true`, so the Error schema documents the optional `fields`                                                                                                          |
| `frontend/src/plans.tsx`                      | the tab title is `CardTitle asHeading="h2"`; the delete error is an inline `span role="alert"` inside the dialog description                                                      |
| `frontend/src/mandalarts.tsx`                 | the edit flag is read once and then removed from the history entry (`replace`, `state: null`)                                                                                     |
| tests                                         | backend: the 400 body with `fields`; frontend: heading level and nesting, the error inside the delete dialog, the edit flag read once; the plan-form mock now sends the real body |

## Decisions

- Field errors are switched on for the whole API, not only plans: the change only adds a field, and every form that already reads `fields` (the shared form helpers) now gets them from the real server.
- The delete dialog keeps its own live region instead of a page notice, because the open dialog hides the rest of the page from screen readers.

## Verification

- Real browser, local dev, 390x844: empty title shows the message under the field with `aria-invalid="true"`; `/plans` and its delete dialog log no React errors; reloading a new Mandalart shows the grid with Edit and Delete. Also checked before the fix at 390x844 and 1440x900: four tabs, period ranges, empty states, add, edit and delete of plans; create, fill, save (81 cells, sub-goal copied to its block) and delete of a Mandalart; the 12-week page reads twelve_week plans; no horizontal scroll.
- `npm run test -w backend`: 265 passed, 0 failed, 42 skipped (DB integration tests need `TEST_DATABASE_URL`; CI runs them).
- `npm run check` (format, lint, standards check, contract, types, tests, skills, build): passed. Frontend 758 passed, 3 skipped. The lint step prints one existing warning about `backend/src/routines.ts:65`, not touched here.
