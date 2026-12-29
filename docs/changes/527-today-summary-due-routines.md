# today_summary counts only the routines due that day (#527)

Issue: https://github.com/sirloinbh/plan-routine/issues/527 (the agent audit reported the same as #561)

The `today_summary` tool counted every active daily routine, so the home screen included routines limited to other weekdays and routines skipped that day, and its total did not match the app.

- `backend/src/data/today.ts` (`dailyFigures`): uses `listMonthDays`, the Records calendar's query, for the one day. A routine counts when it is due on that weekday or was checked, had been created and was not archived yet; a skipped one does not count.
- A past `date` now also respects the created and archived dates, as the Records page does.
- A routine that was checked today and then archived still counts, as on Records; the Today page no longer lists it.

## Verification

- `backend/test/db-today-summary.integration.test.ts` (new): a weekday-limited routine, a skipped one, one created later and ones archived before and after a past date; and the same total as the Today page's checklist. It needs `TEST_DATABASE_URL`, so it was skipped locally and runs in CI.
