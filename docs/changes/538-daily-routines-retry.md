# #538 A retry when the daily routines fail to load

- Issue: [#538](https://github.com/sirloinbh/plan-routine/issues/538)
- Branch: `fix/538-daily-routines-retry`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

A failed load of the Daily routines page showed seven categories with "No routines yet" and their add forms. During a server restart that read as lost data and invited adding duplicates.

## Changes

- `frontend/src/use-routine-list.ts`: `loaded` says whether a list has ever arrived.
- `frontend/src/routines.tsx`: a failed load shows its message with "Reload the list", as the weekly and 4-week pages do. Without a list, the categories and add forms are left out. When a later reload fails, the last list stays on the screen next to the button.

## Tests

- `frontend/src/routines.test.tsx`: a failed first load has the message and the button and no empty text or form, and the button loads the routines.
