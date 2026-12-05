# Mandalart SQL in a data-access module (#404)

The SQL of `mandalart-routes.ts` moved into `backend/src/data/mandalarts.ts`, following `data/routines.ts`. The route keeps input validation, the grid mirroring and transactions; the module holds the queries and the row lock. Behavior and `docs/openapi.json` are unchanged. Refs #404.
