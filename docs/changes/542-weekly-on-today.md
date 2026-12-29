# #542 Unfinished weekly routines on Today

- Issue: [#542](https://github.com/sirloinbh/plan-routine/issues/542)
- Branch: `feat/542-weekly-on-today`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

The README said Today is built from the daily, weekly, 4-week and 12-week routines, but it showed only the daily ones and the 4-week ones near their end. "Gym 3 times a week" never appeared there.

## Decisions (chosen by the coordinator agent on a recommendation, not by the owner)

- 12-week routines that are still open appear in the last 7 days of their 12 weeks, the same rule as the 4-week routines (#7).
- The "All done" stamp and confetti stay with the daily routines. A 3-times-a-week routine cannot be finished in one day, so waiting for it would hide the stamp most days. The "This week" card shows what is still open.

## Changes

- `frontend/src/period-due.tsx` (was `four-week-due.tsx`): the card takes a cadence and is used for "This week", "4-week routines ending soon" and "12-week routines ending soon". The rule for all three is the server's `endsSoon` (7 days or fewer left), which is always true for a week.
- A routine done N times a week counts as open until its week count reaches N, also on a day it is checked. A skipped one is not open.
- `frontend/src/app.tsx`: the three cards follow the daily checklist.
- `README.md`: the Today line says what the page shows.

## Tests

- `frontend/src/period-due.test.tsx`: which weekly routines are open, the count, a check from Today, and the 12-week card only near the end.
- `frontend/src/app.test.tsx`: Today shows all three cards.
