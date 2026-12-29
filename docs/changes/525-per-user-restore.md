# The JSON backup and restore work per user (#525)

Issue: https://github.com/sirloinbh/plan-routine/issues/525

The restore emptied every table with `TRUNCATE`, which ignores row-level security, and wrote back the file's `user_id` unchanged. After the planned role switch (#399) an owner restore would have deleted other users' rows. Today, a file from an install without a sign-in came back as rows of `local`, and the next save of a diary day made a second one.

## Changes

- `backend/src/data/export-import.ts`:
  - Deletes rows in foreign-key order instead of `TRUNCATE`. On a role that obeys row-level security only the signed-in user's rows go, by the policy and by a `WHERE`.
  - Every restored row gets the signed-in user's id, on both kinds of role.
  - Id sequences only move forward, because other users take ids from them too.
  - The tables are locked against writing during the restore; reading goes on.
  - `idempotency_keys` (stored answers for repeated create requests) is neither exported nor restored. An older file that has it is accepted.
- `backend/src/data/export.ts`: exports the same rows the restore replaces.
- `docs/data-export.md`, `backend/src/openapi.ts`: say whose rows are covered.

## Choices made

- **Not `restoreUserBackup` of `backend/src/standard/user-data.ts`:** it takes a fixed table list and would lose what this restore has: tables of later migrations, `keepMissing` (#577), the checks before anything changes and the id sequences.
- **A role that skips row-level security still covers every row.** The app shows its one user all of them, so a smaller export would silently miss rows that are on the screen.
- **The routes stay the owner's alone,** because the files include the shared Level tables. So the refusal the issue asked for "until per-user restore is in place" is not needed.

## Limits

- In a database with several users, a file from another install can hold ids that another user already has. The restore answers 400 and changes nothing. Its own exports always fit.
- Rows that already became double before this change are not merged. An export that holds both is refused with the table's name.

## Verification

- New `backend/test/per-user-restore.integration.test.ts`, with a real role that row-level security applies to: an owner round trip, a restore with `keepMissing`, an empty restore and a refused one all leave the second user's rows as they were; a file with `user_id` `local` restores as the owner's on both kinds of role, and editing its diary day leaves one row.
- `export-import`, `db-export`, `user-scope`, `user-scope-routes` and `export-routes` tests pass. All ran on a throwaway local PostgreSQL 17 with test data only; no real backup was used. Lint and typecheck pass, and the full suite runs in CI.
