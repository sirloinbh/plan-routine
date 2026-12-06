# #413 Drag to reorder routines, chips and steppers for schedules

- Issue: https://github.com/sirloinbh/plan-routine/issues/413
- Branch: `feat/413-sortable-schedule`

## Changes

- `backend/src/routine-routes.ts`, `data/routines.ts`: `POST /api/routines/:id/move` also takes `{ position }` (from 0; past the end is the last place) next to `{ direction }`, so a drop is one request and the group is numbered again in the same transaction. `docs/openapi.json` regenerated; tests: `routine-routes.test.ts` (bad positions are 400), `db-routines-data.integration.test.ts` (to the end and to the front; runs in CI).
- `frontend/src/routine-list.tsx`: the list is the kit `SortableList`: a grip per routine to drag (mouse, touch) or to pick up with Space and move with the arrow keys (announced); Up and Down stay as the plain buttons. `routine-order.ts` finds which routine a drop moved; `use-routine-list.ts` `moveTo` sends it.
- Weekdays are kit `ToggleChips` (read out as the full day name) in the schedule form and the add form. Times a week and the target amount are the kit `NumberInput` stepper (− and +); once a week is 1 and is saved as no count, 2 to 7 as before.
- Tests: `routines.test.tsx` (grip and keys, stepper), `routine-order.test.ts`.

## Not done

- Recurrence picker: the kit one models never, daily, weekly or monthly, not "selected weekdays" or "N times a week", so the chips and stepper above are used instead.
- Swipe to archive with undo: the server has no way to restore an archived routine, so an undo would not be real. It needs a restore endpoint first.
- Segmented control for the cadence: no form of this app chooses a cadence (each page is one cadence).
- The schedule already shows as text such as "Mon, Wed, Fri" after saving (`scheduleText`), unchanged.
- Needs a visual check of the grip, chips and steppers at 390 px.
