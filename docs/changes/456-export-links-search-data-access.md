# Export, project link and search SQL in data-access modules (#456)

The SQL of `export-routes.ts`, `project-link-routes.ts` and `search-routes.ts` moved into `backend/src/data/export.ts`, `data/project-links.ts` and `data/search.ts`, following `data/routines.ts`. The routes keep input validation, file names, CSV text, the duplicate-name 409 and the result shaping. Behavior and `docs/openapi.json` are unchanged. Refs #456.
