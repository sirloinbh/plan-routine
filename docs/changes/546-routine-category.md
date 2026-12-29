# #546 A daily routine moves to another category

- Issue: [#546](https://github.com/sirloinbh/plan-routine/issues/546)
- Branch: `feat/544-routine-periods-order`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

The category of a daily routine was fixed when it was added. Changing it meant archiving the routine and adding it again, which split its history and its streak.

## Changes

- `PATCH /api/routines/:id` takes an optional `category` for a daily routine. The routine goes to the end of the new group and keeps its checks, because they belong to the routine. Its own category again changes nothing. Another cadence answers 400.
- The rename form of a daily routine has a category select. The category is sent only when it changed.
- `docs/openapi.json` is generated again.

Past days in Records and the category rates show the routine under its new category, because the category belongs to the routine and not to each check.

## Verification

- `routine-routes.test.ts`: the move, 404, an unknown category and a weekly routine.
- `db-routines-data.integration.test.ts`: the place at the end of the new group, a repeated request and the kept check. It needs a test database, so it runs in CI.
- `routines.test.tsx`: the select, the request, the new place and the focus. No select for a weekly routine.
- Chrome at 390x844 and 1440x900: the form fits and the routine moves.
