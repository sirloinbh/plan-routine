# Routine queries move to a data-access module (#404, routines)

First of five PRs for #404 (routines, goals, checks, plans, mandalarts).

- New `backend/src/data/routines.ts`: every routine query (list, insert, rename, move with its ordered `FOR UPDATE`, schedule and amount updates, weekly-check merge, project link, archive) moved from `backend/src/routine-routes.ts` unchanged.
- `backend/src/routine-routes.ts` now validates input, calls the data functions and keeps the transactions (`inTransaction` stays the only transaction entry). It has no SQL string. It re-exports `listRoutines`, `routineColumns`, `routineNotFound` and `Db`, so other modules keep their imports.
- API responses and `docs/openapi.json` are unchanged.
- Tests: `backend/test/db-routines-data.integration.test.ts` calls the data functions on a real test database without Express (insert order, move, rename, archive). The existing routine, schedule, skip and amount tests pass unchanged (67 tests, none skipped).
