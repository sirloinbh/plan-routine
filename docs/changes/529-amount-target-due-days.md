# The amount target counts the days a routine is due (#529)

Issue: https://github.com/sirloinbh/plan-routine/issues/529

A Monday, Wednesday and Friday routine with a target of 20 pages, fully done, showed "60 of 140 pages (43%)" next to 100% completion. The page multiplied the target by every day of the period.

- `backend/src/routine-stats.ts`: each amount total of a daily routine also has `dueDays`, the days of the period that match its weekdays, without skipped days. It is `null` for other cadences.
- `frontend/src/stats.tsx`: the target of a period is the target per check times `dueDays`. A period with no due day shows the total only.

An every-day routine keeps its figures: 7 days a week and 28 in four weeks, also for days still to come and days before the routine was added. Only a skipped day now lowers its target, as it does in the completion rate.

## Limits

- Past periods use the weekdays the routine has today, like the completion rates.

## Verification

- `backend/test/routine-stats.test.ts`: due days of a weekday routine, a skipped day, an every-day and a weekly routine.
- `frontend/src/stats.test.tsx`: a fully done three-day routine shows 60 of 60 (100%); the every-day figures are unchanged.
- Lint and typecheck pass; the full suite runs in CI. No browser check: only the numbers in an existing line change.
