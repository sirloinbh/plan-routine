# #410 Streak and completion stamp on the Today checklist

- Issue: https://github.com/sirloinbh/plan-routine/issues/410
- Branch: `feat/410-streak-stamp`

## Changes

- `backend/src/routine-stats.ts`: `GET /api/stats` also returns `dayStreak { current, best }`, the days in a row on which every daily routine that applied was done. A missed routine resets it; skipped and not-applicable routines, and today while a routine is still open, change nothing, so an unfinished today never breaks it and finishing the last routine adds one. Test in `routine-stats.test.ts`.
- `frontend/src/day-streak.tsx`: the kit `Streak` under the date heading of the Today checklist, from the same `/api/stats` query as the stats page. `use-checklist.ts` invalidates that query after a check or a skip, so the number follows the last check without a reload.
- `frontend/src/daily-checklist.tsx`: when every routine of the day is checked or skipped (and one is checked) the kit `CompletionStamp` ("All done") shows and a polite status line says so for screen readers (the line is always in the page, so the change is announced). The kit `Confetti` plays once, the first time an open day turns complete (`use-first-completion.ts`, remembered per day in localStorage); under reduced motion the kit renders nothing.
- `frontend/src/checklist.tsx`: a checked routine's name is crossed out and muted with a short colour transition (also on the weekly, four-week and twelve-week lists). The kit `CompletedText` was not used: its hidden "Done:" prefix would change the checkbox's accessible name.
- Tests: daily-checklist (streak, stamp, live text, strikethrough), `use-first-completion.test.ts`; the other checklist fakes answer `/api/stats`.

## Notes

- The best streak counts from the first record, like the per-routine ones.
- Needs a visual check of the stamp and the confetti on a phone.
