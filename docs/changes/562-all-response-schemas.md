# Response schemas for every operation of the app (#562)

## Purpose

The backend rule asks each route to describe its answer and to check it in a test. After #554 the diary, routines, Mandalart, project link, search, push, export, settings and account routes still did not.

## Changes

- `backend/src/response-schemas.ts`, `backend/src/openapi.ts`: every operation of the app names its `response`; the two CSV downloads name their content type. `docs/openapi.json` is regenerated.
- Route tests call `expectResponse`, also for `POST /api/export/import`, `GET /api/me` and `GET /api/me/summary`. New tests cover a successful `GET /api/periods` and `POST /api/push/test`.
- `backend/test/openapi.test.ts`: an operation without a described answer fails.

No answer changed.

## Left out

- The Level routes (`/api/level...`) come from the managed `backend/src/standard/level.ts`. Their answers have to be described in `sirloinbh/project-standards`.
- The rows inside `GET /api/export` are the tables' own columns, which migrations change, so only the frame of the file is described.

## Checks

- Unit and route tests ran locally. The DB integration tests, which check real rows of every route they call, ran only in CI.
