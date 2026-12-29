# #547 Readable counts on every shade of the Records month

- Issue: [#547](https://github.com/sirloinbh/plan-routine/issues/547)
- Branch: `fix/547-heatmap-contrast`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

The count on a day was always muted grey, whatever the shade below it, and hovering a full day put light text on a light background. The contrast check left open in [#411](411-records-heatmap.md) is done here.

## Changes

- `frontend/src/records.tsx`: the count takes the text colour of its shade. The 67–99% shade is 70% of the primary colour instead of 60%, with light text (dark text in dark mode), because at 60% neither text colour reached 4.5:1. A shaded day shows a border on hover and keeps its shade.

## Measurement

Contrast of the count, measured in Chrome from the painted colours. The date has the same values after the change.

| Shade  | Light before | Light after | Dark before | Dark after |
| ------ | ------------ | ----------- | ----------- | ---------- |
| 0%     | 4.35         | 18.16       | 5.86        | 14.50      |
| 1–33%  | 3.11         | 12.96       | 4.01        | 9.93       |
| 34–66% | 1.86         | 7.76        | 2.12        | 5.26       |
| 67–99% | 1.01         | 6.41        | 1.20        | 7.45       |
| 100%   | 3.78         | 17.18       | 2.05        | 14.23      |

## Tests

- `e2e/records-heatmap.spec.ts`: axe's contrast rule on a month with all five shades, in light and dark, also while a full day is hovered. The month is a fixed answer, because the API cannot store partly done past days for a new routine.

## Checks

- Lint, formatting, type checks and the `records` tests pass locally. The e2e run is left to CI.
- The same axe scan on the built app in headless Chrome, light at 390x844 and dark at 1440x900: no violation, also on hover, and nothing scrolls sideways.
