# Move the SQL of push, reminders, mood stats and today summary into `backend/src/data/` (#456)

## Purpose

Part of #456 (lane 4): the routes and helpers for push, the evening reminder, mood stats and the today summary held their own SQL. Like routines, goals and checks, the queries now live in data-access modules and the routes only validate and decide.

## Changes

| File                                                                        | Change                                                                                        |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `backend/src/data/push.ts` (new)                                            | settings rows, subscription count and upsert, unchecked routine names, the daily claim marker |
| `backend/src/data/mood-stats.ts` (new)                                      | per-day routine tallies and diary scores                                                      |
| `backend/src/data/today.ts` (new)                                           | daily routine total and checked count                                                         |
| `push-routes.ts`, `reminder.ts`, `mood-stats-routes.ts`, `today-summary.ts` | call the data modules; no SQL left; same exports, same responses                              |

## Decisions

- No behaviour change. `readReminderSetting`, `writeReminderSetting` and `uncheckedToday` stay exported from `reminder.ts`, so callers and tests are untouched.
- `docs/openapi.json` is unchanged.

## Verification

- `npm run check` (results in the PR).
