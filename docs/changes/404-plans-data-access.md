# Plan SQL in a data-access module (#404)

The SQL of `plan-routes.ts` moved into `backend/src/data/plans.ts`, following `data/routines.ts`. The route keeps input validation, period maths, audit writes and transactions; the module holds the queries and the row lock. Behavior and `docs/openapi.json` are unchanged. Refs #404.
