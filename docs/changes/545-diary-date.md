# #545 The Diary opens on a chosen date

- Issue: [#545](https://github.com/sirloinbh/plan-routine/issues/545)
- Branch: `feat/545-diary-date-and-form-labels`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

The Diary could only step one day at a time, and Records showed a day without an entry but no way to write it. A day three weeks back took 21 presses.

## Changes

- `/diary?date=YYYY-MM-DD` opens that day, and the address follows the day on screen. The page replaces its own address, so Back still leaves the Diary. Without a date, with today or with a date that cannot have an entry, it opens today.
- `frontend/src/diary-day-field.tsx`: a date field with a calendar in the Diary header, from 2000-01-01 to today.
- Records: "Write diary" or "Edit diary" in the detail of a day, also on a day without any record.
- `frontend/src/format-date.ts`: the check of the day in the address, moved out of `records.tsx` and shared. It uses the kit's `isDate`.
- `frontend/src/settings-sections.ts`: the three cards of Settings load as one chunk instead of three, because they are always shown together. The date field had pushed the JavaScript total to 254.4 KiB, over its budget of 254 KiB; it is 253.2 KiB now.

Unsaved text is not lost: only one draft is kept, so a draft of another day opens before the day in the address, and the message names the day to come back to. A link followed while text is unsaved is refused, like the date buttons.

## Verification

- `diary.test.tsx`: the address and the shown day, dates that cannot be opened, the field, links with and without unsaved text, and a draft of another day with and without something to restore. `records.test.tsx`: the links.
- Chrome (headless, built files, fake API) at 390x844 with touch and 1440x900: Records to the Diary, the next day, a day from the calendar, and Back to Records. The page does not scroll sideways.
