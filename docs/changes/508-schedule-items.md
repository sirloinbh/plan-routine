# #508 The `schedule_items` tool for the personal assistant

project-standards#1722 (parent project-standards#1712). Contract: project-standards `docs/ai-tools.md`, "The `schedule_items` tool".

| File                                        | Change                                                                                                                                                                                                 |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backend/src/schedule-items.ts`             | `scheduleRange` (two dates, in order, at most 62 days), `expandRoutines` (pure: routines over the range, at most 200 items) and `scheduleItems` (anchor, active routines, checks and skips; read only) |
| `backend/src/ai-tools.ts`                   | Registers the read-only `schedule_items` tool                                                                                                                                                          |
| `backend/test/schedule-items.test.ts`       | Weekdays, weekly and 12-week periods, done and skipped, kinds, the 200 cut, range rules                                                                                                                |
| `backend/test/ai-tools.integration.test.ts` | The tool list includes `schedule_items`                                                                                                                                                                |

## What is returned

- A daily routine: one item per day it runs (all days, or its `weekdays`). id `routine-<id>:<date>`.
- A weekly, 4-week or 12-week routine: one item per period, dated at the period start or the range start, whichever is later. id `routine-<id>:<period start>`. The title says the period, with the times per week when set: `Clean the room (2× this week)`.
- `status`: `done` when the period has a check, `skipped` when it has a skip, else `planned`. Skip reasons are never read.
- `kind`: `exercise` → `workout`, `study` and `reading` → `study`, the rest `routine`. `fixed: false`, `minutes: null`, `path: /routines`.
- Read only: without a stored anchor date the range start stands in, and nothing is written (the routes store it on first use).

## Checks

- `node --import tsx --test test/schedule-items.test.ts`: 4 pass
- `npm test -w backend`: 289 pass, 2 fail. The 2 are `migrate-cli.test.ts`, which cannot start the CLI on this Windows PC; this PR does not touch that file or the CLI, and CI runs them on Linux
- `npm run lint`, `npm run typecheck -w backend`, Prettier
