# Move the diary to the new day after midnight (#537)

Issue: https://github.com/sirloinbh/plan-routine/issues/537

A Diary page left open overnight still said "Today" for yesterday, had no way forward, and saved new text as yesterday's entry.

- `frontend/src/diary.tsx`: notices the date change with `useReloadWhenCurrent`, the hook of the checklist, goals and weekly review.
  - Nothing unsaved and the page follows today: it opens the new day.
  - Unsaved text, or a save under way: the text stays with the day it was written for. The heading shows that date, and Next day and Go to today work.
  - An earlier day that is open stays open; only its buttons follow the new date.

## Verification

- `frontend/src/diary.test.tsx`: one new test for each of the three cases. The existing diary tests still pass, with lint and typecheck. The full suite runs in CI.
- No browser check: the page shows states it already had (another day, today).
