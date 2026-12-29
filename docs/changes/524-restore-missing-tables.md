# Restore refuses a file that lacks tables (#524)

Issue: https://github.com/sirloinbh/plan-routine/issues/524

`POST /api/export/import` empties every table of the database before it inserts the file's rows. A table the file did not contain was treated as empty, so an export made before a later migration (for example 017 Level or 020 `user_settings`) wiped those tables and still answered 200, and `{"version":1,"tables":{}}` emptied the database.

- `backend/src/data/export-import.ts`: the check that runs before the `TRUNCATE` now refuses a file with no tables, and a file that lacks a table of the live schema. The message lists the missing tables.
- **Rule chosen: refuse, not leave untouched.** The tables refer to each other by foreign key, so keeping one table's old rows beside restored ones could leave them pointing at rows that no longer exist or now mean something else. The check does not look at whether a missing table has rows, because row-level security can hide other users' rows from it.
- An old file can still be restored on purpose: add each listed table as an empty list (`docs/data-export.md`).

## Verification

- `backend/test/export-import.test.ts` (new, no database): an empty `tables` object and a missing table answer 400 with no `TRUNCATE` or `INSERT`; a table named as `[]` is accepted.
- `backend/test/db-export.integration.test.ts`: the same refusals against PostgreSQL, with a Level row that is still there afterwards. It needs `TEST_DATABASE_URL`, so it was skipped locally and runs in CI.
