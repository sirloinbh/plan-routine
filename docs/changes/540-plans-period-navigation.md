# #540 Period navigation on the Plans page

- Issue: [#540](https://github.com/sirloinbh/plan-routine/issues/540)
- Branch: `feat/540-plans-period-navigation`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

The Plans page showed only the current period of each horizon. A plan saved for next week disappeared, last week's plans could not be edited or marked done, and a search result for an older plan opened the right tab without the plan (a limit left by [#541](541-search-result-pages.md)).

## Changes

- `frontend/src/plans.tsx`: Previous, Current and Next buttons on every tab, sent as `periodStart` to `GET /api/plans`. A period without today is headed "Week", "12 weeks", "Year (52 weeks)" or "10 years". After a save the page shows the period the plan was saved in, unless the period on screen already lists it: a ten-year plan is in the list of each of its ten years ([#528](https://github.com/sirloinbh/plan-routine/issues/528)). The buttons keep the keyboard focus while a period loads.
- `frontend/src/plans-data.ts`: the day a move asks for. Ten-year periods can start in any year, so they move one year at a time.
- `backend/src/data/search.ts`: a plan result also carries `&periodStart=`, and the page opens that period. 12-week plans still open `/twelve-week`.

## Tests

- `frontend/src/plans.test.tsx`: moving between periods, marking last week's plan done, saving into next week, opening a period from the address, ten-year steps and the date limits.
- `backend/test/search.integration.test.ts`: the new paths (real tables, in CI).

## Checks

- Lint, formatting, type checks, the standards check, and the `plans` and `plan-form` tests pass locally. The full `npm run check` was not run (short of memory); CI runs it.
- The built app in headless Chrome with a fake API, at 390x844 and 1440x900: moving, returning and the ten-year step work, nothing scrolls sideways, and axe reports nothing serious.
