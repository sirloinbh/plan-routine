# #392 Level menu

- Issue: [#392](https://github.com/sirloinbh/plan-routine/issues/392)
- Branch: `feat/392-level-menu`
- Date: 2026-11-29 (Asia/Seoul)

## Purpose

The app gets a "Level" menu at `/level`. It shows the long-term goal of this app ("Routines and habits") as levels Lv0 to Lv11 (project-standards ADR-0032). The routes, tables, page, and tests come from the central Level module (project-standards#1268, `docs/level-menu.md` there), which sync delivered. This change only wires the module in. Nothing in it holds a goal value: the owner enters the metrics and targets on the Lv0 setup screen.

## Change

| File                                                     | Content                                                                                                                       |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `database/migrations/017_level_tables.sql`               | An unchanged copy of `backend/src/standard/level-tables.sql`; `backend/test/standard-level.test.ts` checks that the two match |
| `backend/src/app.ts`                                     | `registerLevelRoutes(app, pool)` after the sign-in and the JSON parser, with the other routes                                 |
| `backend/src/openapi.ts`, `docs/openapi.json`            | `...levelOperations` in the operation table; regenerated with `npm run openapi` (51 paths)                                    |
| `frontend/src/app.tsx`                                   | The `/level` route (its own page header) and the "Level" menu item before Settings                                            |
| `frontend/src/app.test.tsx`, `e2e/accessibility.spec.ts` | `Level` in the menu list and in the scanned screens                                                                           |

## Checks

See the PR for the commands and their results.
