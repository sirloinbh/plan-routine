# Back up and export your data

Your data lives only in the PostgreSQL volume (`plan-routine-data`). **`docker compose down -v` deletes that volume and everything in it.** Plain `docker compose down` keeps it.

## Download from the app

Open **Settings**, section **Download your data**:

| Button          | File                                  | Content                                                                                                                                                                                                                                      |
| --------------- | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| All data (JSON) | `plan-routine-export-YYYY-MM-DD.json` | `{ version, exportedOn, tables }`: every row of every table in the database, found at download time (so tables added by later migrations are included). Only the migration runner's `schema_migrations` is left out                          |
| Checks (CSV)    | `plan-routine-checks-YYYY-MM-DD.csv`  | One row per check (`status` done) and per skipped period (`status` skipped): date, routine, cadence, category, checked_at (UTC, empty for a skip), status, amount and unit (the amount shows only while the routine has a unit), skip_reason |
| Diary (CSV)     | `plan-routine-diary-YYYY-MM-DD.csv`   | One row per entry: date, entry, went_well, could_be_better, tomorrow, mood, energy, updated_at (UTC)                                                                                                                                         |

The same files come from `GET /api/export`, `GET /api/export/checks.csv` and `GET /api/export/diary.csv`. They need the shared sign-in like every other `/api` route.

- The JSON export reads all tables in one read-only snapshot, so the tables agree with each other. Dates are `YYYY-MM-DD` and timestamps are ISO 8601 (UTC).
- CSV files are UTF-8 with a byte order mark, so Excel shows Korean text correctly. A text cell that starts with `=`, `+`, `-`, `@`, a tab or a carriage return gets a leading `'`, so a spreadsheet shows it as text instead of running it as a formula.
- **Restore (import):** the "Restore from a JSON file" control on the same screen sends the file to `POST /api/export/import`. It **replaces every table** with the file's rows in one transaction and moves the id sequences past the highest restored id. Type `RESTORE` to confirm. A file with an unknown version, table or column, or rows the database refuses, answers 400 and changes nothing. The body limit is 50 MB.
- **A file must name every table** (#524). A file with no tables, or one that lacks a table the database has, answers 400 and changes nothing, because the restore would delete that table's rows. An export made before a later migration added a table is such a file; the message lists the missing tables. To restore it anyway and leave those tables empty, first download a current copy, then add each listed table to `tables` in the old file as an empty list, for example `"user_settings": []`.

**The files are your real data.** Do not commit them, attach them to issues or PRs, or paste them into chats.

## Database backups on the server

`deploy/backup.sh` (started by `plan-backup.timer`, and before each deploy) dumps the database with `pg_dump` to `/var/backups/plan` and keeps 14 days; it copies the dump to S3 when the server `.env` names a bucket. `plan-restore-check.timer` restores the newest dump into a throwaway container each week and compares row counts. See `deploy/backup.sh` for the exact steps.

A JSON/CSV download is a convenient extra copy for reading or moving data, not a replacement for those dumps.

## Before you run `down -v`

1. Download **All data (JSON)** (and the CSVs if you want them in a spreadsheet).
2. Check that the file is not empty and is stored outside the repository folder.
3. Only then remove the volume.
