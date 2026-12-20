# #499 Per-user settings and the first-run guide

- Issue: https://github.com/sirloinbh/plan-routine/issues/499 (central: sirloinbh/project-standards#1327; pilot: study-log#735)
- Branch: `feat/499-user-settings`

## Changes

- `database/migrations/020_user_settings.sql`: the `user_settings` table (body of `USER_SETTINGS_SQL`) with forced row-level security on `app.user_id`. No backfill: a user who saved nothing reads the owner's defaults (Asia/Seoul, kg, KRW), so nothing changes for the owner. It creates a table only; no existing rows change.
- `backend/src/app.ts`, `backend/src/openapi.ts`, `docs/openapi.json`: `settingsHandlers(pool)` mounted at `GET` and `PUT /api/settings` (behind the shared sign-in).
- `frontend/src/first-run-guide.tsx`: until `saved` is true, shows the welcome screen, then the settings form with the browser's time zone filled in. "Skip for now" is remembered in this browser. A failed load never blocks the app. Wrapped around the shell in `app.tsx`.
- Empty states: Plans and Mandalart get a next-step description (Today, Records and the period pages already had one).
- The JSON export already lists every table at download time, so `user_settings` is included (own row only, by row-level security).
- Tests: `backend/test/user-settings.integration.test.ts` (needs a test DB; runs in CI), `frontend/src/first-run-guide.test.tsx`; `app.test.tsx` answers `/api/settings`.
- Also carries the central sync `project-standards@20a5d64` (adds the two `user-settings.ts` files this change uses).

## Not done

- `trackAction('onboarding-done')`: this app has no `lib/feedback.ts` (the feedback feature is off here).
- Nothing in the app formats dates or amounts with these settings yet; plan-routine shows no weights or money. The time zone is stored for the app to adopt.

## Rollback

Revert the PR; the table is unused by older code and can stay (`DROP TABLE user_settings` removes it).
