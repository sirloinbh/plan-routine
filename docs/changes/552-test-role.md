# The local test database role (#552)

## Purpose

`database/README.md` created the role `plan_test` with `LOGIN` only. Since migration 019 forces row-level security, that role cannot write the test rows and cannot create the roles the isolation tests need, so the documented steps gave failing tests.

## Changes

- `database/README.md`: the role is a superuser of the local container, as in CI (the `POSTGRES_USER` of its PostgreSQL service), with the reasons and the `ALTER ROLE` command for an existing role. `BYPASSRLS` with `CREATEROLE` is not enough: the tests also create databases and drop what another role owns.
- `backend/test/db-helpers.ts`: `withClient` stops at once with a message that points to the README when the role obeys row-level security.

## Checks

- A unit test covers the message for both kinds of role.
- The DB tests ran only in CI, whose role has the same attributes. The README steps were not run on a new local container.
