# #399 Stage 2: user_id and row-level security on the tables of user data

- Issue: https://github.com/sirloinbh/plan-routine/issues/399 (epic sirloinbh/project-standards#1321; also project-standards#1631)
- Branch: `feat/399-user-scope-tables`

## Purpose

Every table of user data gets a `user_id` and a row-level security policy, so one user cannot read or change another's rows. Builds on stage 1 (`app.user_id` set per request).

## Changes

- `database/migrations/019_user_scope.sql`: for `app_settings`, `routines`, `routine_checks`, `diary_entries`, `project_links`, `audit_log`, `weekly_reviews`, `routine_skips`, `push_subscriptions`, `plans`, `mandalarts`, `mandalart_cells` and `plan_routines`: `user_id` (default: the connection's `app.user_id`, else `'local'`), existing rows to the owner (database setting `app.owner_id`; the file fails and changes nothing when rows exist and it is not set; a new database that holds only the checklist item migration 004 adds is accepted and gives it to `'local'`), `NOT NULL`, index, `ENABLE` and `FORCE ROW LEVEL SECURITY`, policy `<table>_user_isolation`. The keys of `app_settings`, `diary_entries`, `weekly_reviews`, `push_subscriptions` and the project link name index now include `user_id`; the `ON CONFLICT` clauses follow.
- Shared on purpose, no `user_id`: the central Level module tables; `idempotency_keys` already holds the user id the API gives it.
- `backend/src/user-scope.ts`: `dbIsolated`, `accessFromEnv` (refuses to start without `OWNER_USER_ID` while the role skips row-level security), `runAsUser`, `userScope(access)`: while the role skips row-level security only the owner is let in; `/level` and the whole-database backup and restore (`GET` and `POST /api/export`, `/api/export/import`, which read and `TRUNCATE` every table) are the owner's alone either way (project-standards#1631). The CSV exports are the user's own and stay open.
- `backend/src/server.ts`: the evening reminder runs as the owner (its settings and devices are the owner's rows).
- `backend/src/app.ts`, `compose.yaml`: the access rule and `OWNER_USER_ID`.
- Tests: `user-scope.integration.test.ts` (a real non-superuser role: user B cannot list or archive user A's routines; the backup and restore routes answer 403 to B; a non-owner gets 403 on a role that skips row-level security; every table is shared on purpose or scoped with a forced policy). Existing tests follow the new `ON CONFLICT` targets.

## Before the merge (user steps, in this order)

1. On the server: `ALTER DATABASE <the app database> SET app.owner_id = '<owner's shared-auth user id>'`.
2. In the app's `.env` on the server: `OWNER_USER_ID=<the same id>`. Without it the new API refuses to start and the deploy rolls back.

## Not done

- A per-user JSON backup and restore (the owner's whole-database one stays). New users do not get the checklist item that migration 004 gives the owner.
- The AI tools run without a request user (stage 3). Until they get one, the database role must stay one that skips row-level security (the current compose user). The non-owner role is a user step after stage 3.

## Verification

- Local Postgres 17, `tsx --test --test-concurrency=1 test/*.test.ts`: 342 tests, 340 pass. The two that fail spawn the `tsx` shim of `node_modules/.bin` and cannot run on Windows (they fail the same way without this change).
- `tsc -p tsconfig.check.json`, eslint (src and test), prettier: clean. CI runs the full suite and e2e.
