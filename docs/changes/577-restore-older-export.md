# Restore an older export that lacks newer tables (#577)

Issue: https://github.com/sirloinbh/plan-routine/issues/577

Since #524 a restore refused every file that lacks a table, so an export made before a later migration could only be restored after editing the JSON by hand.

- `backend/src/data/export-import.ts`: with `keepMissing`, the tables the file lacks keep their current rows. The restore has to empty them too, because PostgreSQL does not truncate a table that others refer to. So it locks them, copies their rows to temporary tables first, and puts them back in foreign-key order in the same transaction. The rows never leave the database, so they come back exactly as stored.
- **Foreign keys:** the database checks each kept row against the restored rows. A kept row that belongs to a row the file does not have makes the whole restore answer 400 and change nothing. Deleting such rows without a word was the alternative, and the issue says to never empty these tables.
- **Damaged files:** an export names every table there was, so a file whose rows point into a table it lacks is refused, with or without `keepMissing`.
- **Rows of other users:** the copy runs with `row_security = off`, so the database refuses it when row-level security would hide rows, instead of losing them.
- `POST /api/export/import`: the 400 for a file that lacks tables also has `missingTables`; `?keepMissing=true` goes on. The answer also lists `kept`.
- `frontend/src/export-section.tsx`: the restore screen names the missing tables in a dialog and sends the file again after a yes.

## Verification

- `backend/test/export-import.test.ts` (no database): the names in the refusal, the order copy, empty, put back, and the refusal of a damaged file.
- `backend/test/db-export.integration.test.ts`: against PostgreSQL, an older export restores and the kept row is unchanged; a damaged file and an orphaned kept row change nothing. It needs `TEST_DATABASE_URL`, so it runs in CI only.
- `frontend/src/export-section.test.tsx`: Cancel sends nothing more; Restore sends the file with `keepMissing=true`.

## Limits

- An export from before migration 016 also names tables that were removed since, and is still refused as "Unknown table".
- A kept row is matched to its parent by id only.
