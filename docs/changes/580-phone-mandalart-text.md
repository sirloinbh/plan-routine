# #580 The start of long cell text in the phone Mandalart overview

- Issue: [#580](https://github.com/sirloinbh/plan-routine/issues/580)
- Branch: `fix/580-phone-mandalart-text`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

On a phone, a cell of the 9x9 overview is 37px wide and high but was allowed four lines of text. The text was centred and cut on both sides, so "Typed phone" showed as "ed pho" with no sign of missing text.

## Changes

- `frontend/src/mandalart-grid.tsx`: the overview shows as many lines as the cell holds (1 to 4, by the width of the cell), so a long text keeps its start and ends with an ellipsis. Below 640px the cell has less padding and a tighter line, which leaves room for two lines at 390px. The read-only grid and the editor's preview share the cell. The enlarged block is unchanged.

## Verification

No unit test: jsdom has no layout. Measured in Chrome with English and Korean texts, in the read-only grid and the editor's preview: all 81 texts stay inside their cells at 390x844 (2 lines) and 1440x900 (4 lines, as before), and at 360, 600 and 700px wide.
