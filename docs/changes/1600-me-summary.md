# #1600 Standard `GET /api/me/summary` for the account center

- Issue: https://github.com/sirloinbh/project-standards/issues/1600 (epic sirloinbh/project-standards#1588)
- Branch: `feat/1600-me-summary`

## Purpose

The account center shows "my apps" without reading app content. plan-routine answers one standard call with the counts and last activity of the signed-in user's records.

## Changes

- `backend/src/app.ts`: `registerMeSummary` (the managed `standard/me-summary.ts`) counts `routines`, `diary_entries`, `project_links`, `weekly_reviews`, `plans`, `mandalarts` and serves `GET /api/me/summary` for the signed-in user. The service route `GET /internal/users/:userId/summary` for shared-auth exists only when `ME_SUMMARY_TOKEN` is set.
- `backend/src/server.ts`, `compose.yaml`: pass `ME_SUMMARY_TOKEN` (empty by default).
- `backend/src/openapi.ts` (and `docs/openapi.json`): the new operation.
- `backend/test/me-summary.test.ts`: no session is 401; every count is for the caller's id only and no row content is returned; the service route is absent without a token and needs it when set. The database's own isolation stays in `user-scope.integration.test.ts`.

## User step (not done here)

- `ME_SUMMARY_TOKEN`: one random value in SSM and the server `.env`, and the same value in shared-auth's config (#1601). Without it only the signed-in route exists.

## Verification

- `tsc`, eslint, prettier, `openapi.test.ts` and the new test; CI runs the full suite and e2e.
