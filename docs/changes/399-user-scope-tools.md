# #399 Stage 3: AI tools run as a user

- Issue: https://github.com/sirloinbh/plan-routine/issues/399 (epic sirloinbh/project-standards#1321)
- Branch: `feat/399-user-scope-tools`

## Purpose

After stage 2 the database role still skips row-level security because the AI tools ran without a user. This stage gives each tool call the user its signed token names, so the non-owner role can be created later (a user step, not done here). Same pattern as study-log#716.

## Changes

- `backend/src/user-scope.ts`: `toolsAsCaller` runs a read tool inside `runAsUser` and sets `app.user_id` on the transaction of a write tool (`caller.owner` is the shared-auth user id).
- `backend/src/app.ts`: with the sign-in on, the AI tools are wrapped with `toolsAsCaller`.

## Not done

- Creating the non-owner database role and switching `DATABASE_URL` to it: user step. No migration and no data change here.

## Verification

- `backend/test/user-scope.test.ts`: a new test for the tool wrapper.
- `tsc`, eslint, prettier; CI runs the full suite and e2e.
