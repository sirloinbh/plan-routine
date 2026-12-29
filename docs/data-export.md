# Back up and export your data

Your data lives only in the PostgreSQL volume (`plan-routine-data`). **`docker compose down -v` deletes that volume and everything in it.** Plain `docker compose down` keeps it.

## Download from the app

Open **Settings**, section **Download your data**:

| Button          | File                                  | Content                                                                                                                                                                                                                                      |
| --------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All data (JSON) | `plan-routine-export-YYYY-MM-DD.json` | `{ version, exportedOn, tables }`: your rows of every table, found at download time (so tables added by later migrations are included). The migration runner's `schema_migrations` and the stored answers in `idempotency_keys` are left out |
| Checks (CSV)    | `plan-routine-checks-YYYY-MM-DD.csv`  | One row per check (`status` done) and per skipped period (`status` skipped): date, routine, cadence, category, checked_at (UTC, empty for a skip), status, amount and unit (the amount shows only while the routine has a unit), skip_reason |
| Diary (CSV)     | `plan-routine-diary-YYYY-MM-DD.csv`   | One row per entry: date, entry, went_well, could_be_better, tomorrow, mood, energy, updated_at (UTC)                                                                                                                                         |

The same files come from `GET /api/export`, `GET /api/export/checks.csv` and `GET /api/export/diary.csv`. They need the shared sign-in like every other `/api` route.

- The JSON export reads all tables in one read-only snapshot, so the tables agree with each other. Dates are `YYYY-MM-DD` and timestamps are ISO 8601 (UTC).
- CSV files are UTF-8 with a byte order mark, so Excel shows Korean text correctly. A text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`, so a spreadsheet shows it as text instead of running it as a formula.
- **Restore (import):** the "Restore from a JSON file" control on the same screen sends the file to `POST /api/export/import`. It **replaces your data** with the file's rows in one transaction and moves the id sequences past the highest restored id. Type `RESTORE` to confirm. A file with an unknown version, table or column, or rows the database refuses, answers 400 and changes nothing. The body limit is 50 MB.
- **Whose rows (#525):** every restored row becomes the signed-in user's, whatever `user_id` the file has. So a file from an install without a sign-in (`user_id` `local`) can be restored on the server. When the database role obeys row-level security, the download and the restore cover only the signed-in user's rows and the shared Level tables. A role that skips it serves the owner alone, and there both cover every row. Both stay open to the owner only.
- **Refused with 400, nothing changed:** a file with two rows for the same day once both belong to one user, and, in a database with several users, a file whose row ids another user already has.
- **An older export** lacks the tables that later migrations added (#577). The screen names those tables and asks before it goes on. If you say yes, they keep their current rows and every other table is replaced with the file's rows. Through the API, the first answer is a 400 with the names in `missingTables`; send the file again to `POST /api/export/import?keepMissing=true` to go on.
- **A file that cannot be an export is still refused** and changes nothing: one with no tables, or one whose rows belong to a table it lacks (for example checks without their routines). An export from before a table was removed names an unknown table and is refused too.
- **Kept rows must still fit.** If a kept row belongs to a row the file does not have (for example a skipped day of a routine made after the export), the restore answers 400, names the table and changes nothing.

**The files are your real data.** Do not commit them, attach them to issues or PRs, or paste them into chats.

## Database backups on the server

`deploy/backup.sh` (started by `plan-backup.timer`, and before each deploy) dumps the database with `pg_dump` to `/var/backups/plan` and keeps 14 days; it copies the dump to S3 when the server `.env` names a bucket. `plan-restore-check.timer` restores the newest dump into a throwaway container each week and compares row counts. See `deploy/backup.sh` for the exact steps.

A JSON/CSV download is a convenient extra copy for reading or moving data, not a replacement for those dumps.

## Before you run `down -v`

1. Download **All data (JSON)** (and the CSVs if you want them in a spreadsheet).
2. Check that the file is not empty and is stored outside the repository folder.
3. Only then remove the volume.
