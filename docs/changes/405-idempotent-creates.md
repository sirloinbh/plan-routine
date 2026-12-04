# Idempotent creates (#405)

Part of the "Raise the engineering level" epic (project-standards#1329). Uses the shared module (project-standards#1466, docs/idempotency.md): the managed `backend/src/standard/idempotency.ts` (`features.idempotency`).

- `database/migrations/018_idempotency_keys.sql`: the shared `idempotency_keys` table (`backend/test/idempotency.test.ts` checks the file holds `IDEMPOTENCY_SQL` unchanged).
- `backend/src/app.ts`: `idempotent(pool)` in front of the routines, goals, plans, mandalarts and project-links routers. Only a POST with an `Idempotency-Key` header is touched; without the header a route behaves as before.
- `frontend/src/lib/create-key.ts`: `useCreateKey` on the shared `createRetryKeys`; one key per request body, renewed after a success. The five create call sites (routine list, goals, plan form, project links, new Mandalart) send it.
- Tests: `backend/test/db-idempotency.integration.test.ts` (one row and the same answer for a repeated key on each of the five creates, 422 for another body; runs in CI with the database), `backend/test/helpers.ts` can send headers, and a frontend test for the key hook.

Not done: the nightly `purgeExpiredKeys` call (the table is small and an expired key is replaced when it comes back; plan-routine's job list can call it in a later card), and the OpenAPI header entry (plan-routine has no OpenAPI table).
