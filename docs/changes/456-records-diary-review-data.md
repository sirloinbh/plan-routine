# Records, diary and weekly review queries move to data modules (#456)

Part of #456 (the remaining routes' SQL into `backend/src/data/`); this is the records, diary and weekly review part.

- New `backend/src/data/records.ts` (month calendar, one day's routines and diary), `backend/src/data/diary.ts` (entry read and upsert, the day's routines for the feedback) and `backend/src/data/weekly-review.ts` (routines, checks, skips, notes read; notes upsert), moved from `record-routes.ts`, `diary-routes.ts` and `weekly-review-routes.ts` unchanged.
- The three route files keep input validation and the date rules and have no SQL string. `diary-routes.ts` re-exports `entryColumns`, which `mood-stats-routes.ts` still imports from there.
- `backend/src/day-records.ts` is unchanged: it only builds a SQL fragment (no query) and is used by files of other parts of #456.
- API responses and `docs/openapi.json` are unchanged.
- Tests: `backend/test/db-records-data.integration.test.ts` calls the data functions on a real test database without Express. The existing diary, records, weekly review and day-records tests pass unchanged (41 tests with the new one, none skipped).
