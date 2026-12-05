# Stats endpoint without the full history read (#403)

## Purpose

`GET /api/stats` read every row of `routine_checks` and `routine_skips` on each call, so it slowed down as history grew. Most of those rows only matter for best streaks.

## Changes

| File                                               | Change                                                                                                                                                                                         |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `backend/src/routine-stats.ts`                     | New `statsWindowStart` (first week boundary any list reaches back to). `StatsCheck.count` lets one row stand for several N-per-week checks. `buildStats` takes `olderChecks` / `olderSkips`.   |
| `backend/src/stats-routes.ts`                      | Reads checks and skips from the window on in full. Older checks come back grouped per period (N-per-week grouped per week, with a count), older skips as one row per period, for streaks only. |
| `backend/test/routine-stats.test.ts`               | Grouped rows count as N checks; window start is a week boundary and covers every list.                                                                                                         |
| `backend/test/db-stats-window.integration.test.ts` | Year-long data set: the endpoint output equals `buildStats` over all rows.                                                                                                                     |

The response shape is unchanged (`docs/openapi.json` untouched). No migration: the existing `period_start` indexes (`routine_checks_period_idx`, `routine_skips_period_idx`) serve the range reads.

## Verification

- `npm run check` with the test DB on port 15422 (results in the PR).
