# JSON export restore (#406)

`POST /api/export/import` (`backend/src/export-routes.ts`, `backend/src/data/export-import.ts`) restores a file made by `GET /api/export`: it checks the version, table names and column names against the live schema, empties every table, inserts parents before children with `json_populate_recordset`, and restarts each identity sequence past its highest id, all in one transaction. A bad file answers 400 and changes nothing. The route has its own 50 MB JSON parser and is mounted before the 256 kb one in `app.ts`.

The export screen has a "Restore from a JSON file" control; the user types `RESTORE` before the file is sent. A DB integration test exports, changes the data, restores, and checks the rows and the next id match; a route test covers the 400 for a bad file.
