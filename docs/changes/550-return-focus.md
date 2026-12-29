# #550 Focus returns to the opener when a dialog or sheet closes

- Issue: [#550](https://github.com/sirloinbh/plan-routine/issues/550)
- Branch: `feat/550-return-focus`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

Five dialogs and sheets open by state, without a Radix trigger, so closing them dropped the focus to the page body and a keyboard user started again from the top.

## Changes

The shared hook `useReturnFocus` now remembers the opener. When the opener is gone, the focus goes to a fallback.

| Dialog or sheet               | Opener                         | Fallback                                                |
| ----------------------------- | ------------------------------ | ------------------------------------------------------- |
| Mandalart zoom and cell sheet | the Zoom in button or the cell | the grid                                                |
| New Mandalart                 | the button                     | the New Mandalart button of the redrawn page            |
| Records day sheet             | the day                        | the month heading, also for a day opened by the address |
| More sheet                    | More                           | More                                                    |
| Plan form                     | Edit or Add plan               | Add plan                                                |

## Tests

A focus assertion for each of them in the `mandalarts`, `mandalart-editor`, `plan-form`, `records` and `app` tests.

## Checks

- Lint, formatting, type checks and these test files pass locally. The full `npm run check` was not run (short of memory); CI runs it.
- The built app in headless Chrome with a fake API and the keyboard only (Enter, then Escape), at 390x844 and 1440x900: the focus is back on the opener each time, and nothing scrolls sideways.
