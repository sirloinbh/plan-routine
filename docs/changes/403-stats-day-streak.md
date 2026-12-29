# #403 A faster stats answer, and a small one for the Today page

- Issue: [#403](https://github.com/sirloinbh/plan-routine/issues/403)
- Branch: `perf/403-stats-streak`
- Date: 2026-12-30 (Asia/Seoul)
- Earlier part: [bounded reads](403-stats-bounded-reads.md)

## Purpose

The Today page asked for the whole stats answer after every check, only to show the day streak. Building that answer copied an array for every check and did the same date arithmetic once per routine and day.

## Changes

- `GET /api/stats/day-streak` answers only `dayStreak`, from the daily routines. The Today page uses it; `GET /api/stats` still has the field and is unchanged.
- `backend/src/routine-stats.ts`: checks are looked up per routine, N-per-week checks are counted once per week, and the daily streaks share one list of dates. The rules are the same.

## Measurement

`buildStats` and `buildDayStreak` on generated data (24 routines, 15 of them daily), median of 15 runs on the development PC. It covers the calculation, not the database reads, which this change leaves as they were for `GET /api/stats`.

| History | Checks | Before  | After   | Day streak only |
| ------- | ------ | ------- | ------- | --------------- |
| 1 year  | 5,713  | 22.5 ms | 9.9 ms  | 2.0 ms          |
| 3 years | 16,980 | 94.1 ms | 22.5 ms | 4.8 ms          |

On 12 generated one-year data sets the old and the new code gave the same output, and the day streak alone was the same too.

## Decision

Folding old history into streak runs in SQL, the idea this card was kept open for, is not done. It would repeat the weekday, N-per-week, skip and archive rules in SQL to save part of the 10 ms above.

## Tests

- `backend/test/routine-stats.test.ts`: every day-streak case also runs the new calculation.
- `backend/test/db-stats-window.integration.test.ts`: the new endpoint against the whole history (real tables, in CI). The existing comparison of `GET /api/stats` with the whole history stays.
