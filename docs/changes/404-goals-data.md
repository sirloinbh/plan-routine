# Goal queries move to a data-access module (#404, goals)

Second PR for #404 (after routines, #448).

- New `backend/src/data/goals.ts`: every goal query (list up to a period, linked routines, insert, title update, delete, the row lock, replacing routine links with `FOR SHARE`, the review lock and the one-statement review save) moved from `backend/src/goal-routes.ts` unchanged.
- `backend/src/goal-routes.ts` keeps input validation, the current-period rule and the transactions (`inTransaction` stays the only transaction entry). It has no SQL string.
- API responses and `docs/openapi.json` are unchanged.
- Tests: `backend/test/db-goals-data.integration.test.ts` calls the data functions on a real test database without Express. The existing goal tests pass unchanged (19 tests, none skipped).
