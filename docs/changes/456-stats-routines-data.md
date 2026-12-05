# Stats and routine helper SQL into `backend/src/data/` (#456)

## Purpose

Part of #456 (lane 2): `stats-routes.ts` and `routines.ts` still held SQL. The routes now validate and call data-access functions, like `data/routines.ts` (#404).

## Changes

| File                           | Change                                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/data/stats.ts`    | New `loadStatsRows`: the routines, windowed checks and skips, and compact older rows queries moved here unchanged                           |
| `backend/src/stats-routes.ts`  | Only reads the anchor date, calls `loadStatsRows`, and answers with `buildStats`                                                            |
| `backend/src/data/routines.ts` | Now holds `anchorSettingKey` and `routineAnchorDate` (the `app_settings` SQL), typed with `Db`                                              |
| `backend/src/routines.ts`      | Keeps the zod input schemas and `normalizeWeekdays`; re-exports `anchorSettingKey` and `routineAnchorDate` so existing imports keep working |

No behavior change: the same queries, the response shape and `docs/openapi.json` are unchanged. The existing stats tests (`routine-stats.test.ts`, `db-stats*.integration.test.ts`, including the year-long equality test) cover both moved pieces.

## Verification

- `npm run check` with the test DB on port 15422 (results in the PR).
