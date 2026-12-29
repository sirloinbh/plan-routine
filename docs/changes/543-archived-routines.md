# #543 List archived routines with a Restore button

- Issue: [#543](https://github.com/sirloinbh/plan-routine/issues/543)
- Branch: `feat/543-archived-routines`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

An archived routine could be brought back only through the Undo toast, which lasts 6 seconds. No screen or endpoint listed archived routines, although the server restores one at any time ([#413](413-restore-archive.md)).

## Changes

- `GET /api/routines?archived=true`: the archived routines, last archived first, optionally of one cadence. Without the parameter the answer is unchanged.
- `frontend/src/archived-routines.tsx`: an "Archived routines" section, closed at first, on the daily, weekly, 4-week and 12-week routine pages. It loads when it opens and follows every archive and restore on the page. Restore puts the routine at the end of its group with its past records, as Undo does, and moves the focus to it.

## Tests

- `backend/test/routine-routes.test.ts`: the parameter and its refusal. `backend/test/db-routines-data.integration.test.ts`: which routines are listed and in which order (real tables, in CI).
- `frontend/src/routines.test.tsx`: archive, open, restore, and a refused restore.

## Checks

- Lint, formatting, type checks, the standards check and the named single test files pass locally, apart from the DB test, which runs in CI. The full `npm run check` was not run (short of memory).
- The built app in headless Chrome with a fake API, Daily routines at 390x844 and Weekly routines at 1440x900: opening and restoring work, the focus lands on the restored routine, nothing scrolls sideways, and axe reports nothing serious.
