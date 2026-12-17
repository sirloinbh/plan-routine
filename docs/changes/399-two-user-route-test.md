# #399 Stage 3: a two-user test for every route family

- Issue: https://github.com/sirloinbh/plan-routine/issues/399 (epic sirloinbh/project-standards#1321)
- Branch: `test/399-two-user-route-test`

## Purpose

Stages 1 to 3 scoped the tables, the requests and the AI tools to the signed-in user, but only `/api/routines` had a two-user test. This adds one for every family of routes, so a route that forgets its scope fails a test.

## Changes

- `backend/test/user-scope-routes.integration.test.ts`: a real non-superuser role (row-level security applies). User A writes a routine, a skip, a check, a diary entry, a plan, a goal, a mandalart, a project link, a weekly review, a reminder setting and a push device. User B then:
  - reads every list, detail, search, stats and CSV route and never sees a word of A's data;
  - gets 404 on 19 change routes aimed at A's ids (routine edit, move, schedule, amount, project link, archive, restore, checks, skips; plan, goal, mandalart and project link edit and delete);
  - writes the same keys as A (same diary day, week, project name, reminder setting) without touching A's rows;
  - cannot remove A's push device.
    Then A reads every piece back unchanged.
- No source, migration or data change.

## Not done (still open on #399)

- A per-user JSON backup and restore: waits for the shared template of project-standards#1631. The owner's whole-database backup stays owner-only.
- The evening reminder keeps running for the owner only; new users get no reminder until the apps open to more users (project-standards#1319).
- The non-owner database role and `DATABASE_URL` switch: user step.

## Verification

- Local Postgres 17: `user-scope-routes.integration.test.ts` and `user-scope.integration.test.ts`, all pass.
- `tsc`, eslint, prettier on the changed files. CI runs the full suite and e2e.
