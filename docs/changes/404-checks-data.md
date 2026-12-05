# Check and skip queries move to a data-access module (#404, checks)

Third PR for #404 (after routines #448 and goals #453; plans and mandalarts are in another lane).

- New `backend/src/data/checks.ts`: the checklist query, the routine row lock (`FOR UPDATE`), the skipped test, saving and removing a check, the check-in-period test, and saving and removing a skip, moved from `backend/src/check-routes.ts` unchanged.
- `backend/src/check-routes.ts` keeps input validation, the editable-days rule, the period calculation and the transactions (`inTransaction` stays the only transaction entry). It has no SQL string.
- API responses and `docs/openapi.json` are unchanged.
- Tests: `backend/test/db-checks-data.integration.test.ts` calls the data functions on a real test database without Express (check, amount kept or cleared, skip reason replaced, removal). The existing check, skip and amount tests pass unchanged (28 tests, none skipped).
