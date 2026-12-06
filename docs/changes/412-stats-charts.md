# #412 Completion rates with KPI cards, routine sparklines and amount bullets

- Issue: https://github.com/sirloinbh/plan-routine/issues/412
- Branch: `feat/412-stats-charts`

## Changes

- `frontend/src/stats-kpis.tsx`: a row of three kit `KpiCard`s above the rates: this week's completion rate (with the change in points from last week and the last 8 weeks as a line), the longest streak among active routines (with the routine's name and its own unit), and the number of active routines by cadence. A week with no records shows "–", not 0%.
- `frontend/src/stats.tsx`: each routine row has a kit `Sparkline` of its last 8 periods that counted (done 1, missed 0; open, skipped and not-applicable periods are left out, like the rates), with "Last N periods: M done" next to it.
- `frontend/src/amount-bullet.tsx`: the amounts of a daily routine are shown against its target as a bullet bar (bar = recorded, line = target times the period's days), with "35.5 of 140 pages (25%)" in text. The kit has no bullet component, so it is app-local like money-ledger's. Weekly and longer cadences keep totals only: their number of checks per period is not in the stats, so a target for the period would be a guess.
- `frontend/src/stats-units.ts`: the streak unit helpers.
- The two trend charts already use the kit `LineChart` with a table (#464), so no hand-written chart SVG remains in `stats-trend.tsx`; the mood averages stay beside the trend as before. The rate rows keep their text and bar.
- Tests: `stats.test.tsx` (KPI row, empty state, sparkline, bullet text).

## Not done

- Needs a visual check of the KPI row at 390 px and the bullets.
