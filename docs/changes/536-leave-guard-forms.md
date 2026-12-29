# Ask before leaving unsaved review and plan text (#536)

Issue: https://github.com/sirloinbh/plan-routine/issues/536

Typed text in the weekly review, the 12-week review and the plan form was lost without a question when the page or the form closed. Earlier records (#281, #8) named this as a limit.

- `frontend/src/leave-guard.ts` (was `mandalart-leave.ts`) and the new `leave-dialog.tsx`: the Mandalart editor's guard and question, now shared.
- `frontend/src/weekly-review.tsx`: asks while any week has an unsaved note, also a week that is not on screen. A note typed back to its saved text is no longer unsaved.
- `frontend/src/twelve-week.tsx`: asks while any review card has an unsaved answer or note.
- `frontend/src/plan-form.tsx`: Escape, a click outside, the close button and Cancel ask "Discard your changes?" when a field changed. The browser's Back asks through the leave guard. Cancel no longer closes the form while a save is running.
- `frontend/src/test/router.tsx`: renders a screen inside a router, which the guard needs.

## Choice made

A question instead of a stored draft as in the Diary: the Mandalart editor already asks, and three more stored drafts would each need their own rules for conflicts with the saved text.

## Limits

- Navigation from code (the top-bar search) is still not guarded: #535.
- On the 12-week page a new goal's title, a rename and routine ticks are not guarded; the issue covers the reviews.

## Verification

- `weekly-review.test.tsx`, `twelve-week.test.tsx`, `plan-form.test.tsx`: leaving or closing with typed text asks, Cancel or Keep editing keeps it, and unchanged or saved text does not ask.
- `leave-guard.test.tsx`, `mandalart-editor.test.tsx`, `plans.test.tsx`: still pass.
- Chrome at 390x844 and 1440x900, production build with a mocked API: browser Back asks on both reviews and Leave goes to the page before; Escape and an outside click ask in the plan form, and focus returns to the title.
- Lint and typecheck pass. The full suite runs in CI only, because this PC is short of memory.
