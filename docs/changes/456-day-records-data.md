# day-records helper moves into data/ (#456)

`backend/src/day-records.ts` builds the SQL fragment for "the daily routines of a day" (`dailyRoutineOn`), so it counts as SQL for #456. It moves to `backend/src/data/day-records.ts` unchanged; the importers (`data/records.ts`, `data/diary.ts`, `data/push.ts`, `data/mood-stats.ts`, `test/day-records.test.ts`) and one comment in `routine-stats.ts` follow. No behavior change.
