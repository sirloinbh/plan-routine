# #413 Restore an archived routine, and archive with undo

- Issue: https://github.com/sirloinbh/plan-routine/issues/413 (follow-up to `413-sortable-schedule.md`)
- Branch: `feat/413-restore-routine`

## Changes

- `backend/src/data/routines.ts` `restoreRoutine`, `routine-routes.ts` `POST /api/routines/:id/restore`: an archived routine comes back at the end of its group (the order of the routines that stayed is not touched) and its past checks count again. A missing or not-archived routine is a 404, so a second restore changes nothing. `openapi.ts` and `docs/openapi.json` have the new operation.
- `frontend/src/use-routine-list.ts`: archiving is one press with no confirm step. A toast "Archived 'name'" with Undo follows; Undo calls restore, reloads the lists and puts focus on the routine's Rename button. The status notice keeps saying it was archived and that past records are kept.
- `frontend/src/routine-list.tsx`: on a touch screen (`(pointer: coarse)`) each row is the kit `SwipeToDelete` with the label Archive; elsewhere the Archive button stays. The "Confirm archive" button is gone.
- Tests: `routine-routes.test.ts` (restore, 404, bad id), `db-routines-data.integration.test.ts` (restore to the end of the group, second restore is a 404; runs in CI), `routines.test.tsx` (Undo restores, touch screen has one swipe Archive per row), and the confirm clicks removed from `routines.test.tsx` and `period-routines.test.tsx`.

## Not done

- Recurrence picker: still the chips and stepper from the first part. The kit picker has no "selected weekdays" or "N times a week".
- A restored routine does not get its old place back; it goes to the end of the group. Remembering the old place would need a stored sort order that the other routines then have to respect.
- The toast and the notice both announce the archive. The notice is kept because it stays on screen after the toast has gone.
- Needs a visual check of the swipe row at 390 px, and a check that dragging the row sideways does not fight the drag grip of the sortable list.
