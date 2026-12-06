# Stats trend charts use the kit LineChart (#464)

The two trend cards on the stats page (weekly, 4-week) drew an SVG by hand and listed the values in a details block. They now use the kit `LineChart` from design-system 1.3.0: a fixed 0 to 100% axis (`min`, `max`), a gap instead of a false 0% for a period with no records, and the values in a table under "Show as a table" (each row reads like `50% (2/4)`).

| File                           | Change                                                                                                   |
| ------------------------------ | -------------------------------------------------------------------------------------------------------- |
| `frontend/src/stats-trend.tsx` | `TrendChart` maps the periods to `LineChart` data; a trend with no records at all shows "No records yet" |
| `frontend/src/stats.test.tsx`  | The trend tests check the figure, the table rows (`50% (2/4)`, a dash for the gap) and the empty state   |

The earlier decision "charts not adopted" (project-standards#1177) was because the kit chart had no fixed axis and no gaps; 1.3.0 has both.

## Tests

`npm run test -w frontend -- src/stats.test.tsx src/app.test.tsx`: 36 passed. Lint, format and typecheck pass. Full check and e2e run in CI.
