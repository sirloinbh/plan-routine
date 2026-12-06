# #411 Records month as a completion heatmap, a month picker and a bottom sheet for the day

- Issue: https://github.com/sirloinbh/plan-routine/issues/411
- Branch: `feat/411-records-heatmap`

## Changes

- `frontend/src/records.tsx`: each day is shaded by the share of its routines done, in the kit heatmap's bands (`bandLevel`): none, 1–33%, 34–66%, 67–99% and 100%, with a legend under the month. The "checked/total" text stays on each day, the day's accessible name still reads "…: daily routines 2/4 done, diary written", and the diary-written dot stays as a second mark (it is now drawn with the foreground colour so it shows on the darkest shade).
- A `MonthField` ("Go to month") next to Previous month and Next month; it moves the calendar only for a whole month between 2000-01 and the current month.
- On a phone (under 768px) tapping a day opens its records in a bottom `Sheet`; the browser back gesture closes the sheet (it takes one history entry while open, and removes it when closed by the button). From 768px the day stays under the calendar as before.
- Tests: `records.test.tsx` (shades and names, month field, phone sheet and back), `app.test.tsx`.

## Not done

- The kit `Heatmap` component itself was not used: it names each square "date: value unit", so a day could not read "2/4 done", and it lays out weeks as columns. The month grid, its day buttons and the 7-column layout are kept, shaded with the kit's band helper. A kit option for a custom square label would let it switch (not filed; say if wanted).
- Needs a visual check: shade contrast at all five levels in light and dark, and the sheet on a phone.
