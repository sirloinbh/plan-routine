# A browser test that writes through the real stack (#556)

## Purpose

The browser tests only opened pages of an empty database. No test ran a user action through the browser, the API and the database together, and a merge to `main` deploys.

## Changes

- `e2e/save-flow.spec.ts` (new): adds a daily routine, checks it on Today, reloads and sees it checked, then saves a diary entry, asks the API for it and reloads. It archives its routine at the end.
- `e2e/seed.ts` (new): routines (one checked, one with a unit, one three times a week), a plan and a filled Mandalart, written through the API. Running it again adds nothing.
- `e2e/accessibility.spec.ts` and `e2e/menu-pages.spec.ts` use that data and also scan the Mandalart page.

Nothing depends on the date: the names carry the time of the run, and the day comes from the API. The tests write only to the e2e test database that `playwright.config.ts` asks for.

The Vite server stands in for nginx in this job, so the nginx rules are not covered.

## Checks

- The specs ran locally against a small fake API, with all open pull requests of this series merged: the save flow and the smoke test on both projects, the accessibility scan on desktop, the width scan on both. The fake is not in the repository.
- Against the real API and database they run in CI only.
- The accessibility scan needs #547: a Records day with checks failed the contrast rule before it.
