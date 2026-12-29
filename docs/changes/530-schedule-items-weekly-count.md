# schedule_items counts the checks of a times-per-week routine (#530)

Issue: https://github.com/sirloinbh/plan-routine/issues/530 (the agent audit reported the same as #560)

A routine done N times a week stores one check per day, but the `schedule_items` tool looked only for a check on the week's Sunday. A 3-times routine checked on Monday, Wednesday and Friday was still `planned`, and one Sunday check made it `done`, so the personal assistant scheduled finished routines again and dropped unfinished ones.

- `backend/src/schedule-items.ts`: the status comes from `checkLookup` in `routine-stats.ts`, the rule the statistics already use. A times-per-week routine is `done` once its week holds N checks; every other routine still has one check at its period start.
- The checks are loaded up to 6 days past the range, so a week that ends after it is counted in full.

## Verification

- `backend/test/schedule-items.test.ts`: N checks on other days than Sunday is `done`; one Sunday check of three, two of three, and checks of the neighbouring weeks are `planned`; a once-a-week routine works as before.
- `backend/test/db-schedule-items.integration.test.ts` (new): the same through the real queries, with a check after the range's end. It needs `TEST_DATABASE_URL`, so it was skipped locally and runs in CI.
