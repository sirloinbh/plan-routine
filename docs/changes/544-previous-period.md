# #544 Checking the previous period and another day of the week

- Issue: [#544](https://github.com/sirloinbh/plan-routine/issues/544)
- Branch: `feat/544-routine-periods-order` (with [#546](546-routine-category.md) and [#549](549-reorder-at-once.md))
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

The server takes checks for today and the seven days before it, but the weekly, 4-week and 12-week pages could only check the current period on today's date. A task done on Saturday and remembered on Sunday counted as missed in the weekly review and broke the streak.

## Changes

- `frontend/src/period-routines.tsx`: a "Previous period" button opens the period before this one while its last day is one of the seven days before today, and "Go to this week" (or "these 4 weeks", "this period") comes back. The focus goes to the heading of the period.
- With a routine that is done several times a week, "Day to check" chooses the day within the week on screen.
- `frontend/src/checklist.tsx`: the count says "last week" when that week is shown. The days left are hidden for a period that is over.
- `AGENTS.project.md`: removed the sentence about a "no login" line in `AGENTS.md`, which no longer exists.

No server change: the API already accepted these dates.

## Verification

- `period-routines.test.tsx`: last week checked on the first day of a new week, no previous period for a 4-week period that began over a week ago, and a check for another day of the week.
- Chrome (headless, built files, fake API) at 390x844 with touch and 1440x900: the check goes to last week's Saturday, a times-per-week check goes to yesterday, the focus is on the heading, and the page does not scroll sideways.
