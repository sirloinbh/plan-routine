# Response schemas for the routes the screens read first (#554)

## Purpose

Only one of about 58 operations described its answer, and no route test compared a real answer with the document. Renaming a field such as `dayStreak` passed CI and broke the page.

## Changes

- `backend/src/response-schemas.ts` (new): Zod schemas of the answers of the checklist, check, skip, records, stats, weekly review, goals and plans routes.
- `backend/src/openapi.ts`: 20 operations name their `response`; `docs/openapi.json` is regenerated.
- Route tests of these features call `expectResponse` on a complete answer. The fake rows now have every column the SQL returns.
- `backend/test/helpers.ts`: when a test uses a real database pool, `withApi` checks every success answer against the operation table. A renamed SQL column therefore fails the DB tests, which fake rows cannot show.

No answer changed.

## Frontend types later

`docs/openapi.json` now describes these answers, so the hand-written frontend types can be replaced or checked in one of two ways:

1. Generate types from the document with a tool such as `openapi-typescript` (a new development dependency, so the owner has to confirm it).
2. Without a new package: check the fakes of the frontend tests against the document's schemas.

## Checks

- Renaming `dayStreak` in `buildStats` made the stats route test fail with the missing field; the edit was reverted.
- A temporary test with a real pool class and an incomplete row made `withApi` fail; it was removed.
- Unit and route tests ran locally. The DB integration tests ran only in CI.
