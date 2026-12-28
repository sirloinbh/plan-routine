# Use the shared CSV helper (#513)

## What changed

- The CSV exports escape cells with `csvCell` from `backend/src/standard/files.ts`. The output is the same as before for every value the app writes.
- The app takes no files on the server (the data import sends JSON), so there is no upload to check.

## Tests

`backend/test/export-csv.test.ts` covers the formula guard and the number cells.
