# Reset checklist drafts when the shown day changes (#534)

Issue: https://github.com/sirloinbh/plan-routine/issues/534

An amount typed for today stayed in the field after "Previous day", and Save amount wrote it to yesterday. An open skip form moved along the same way.

- `frontend/src/checklist.tsx`: the amount field and the skip form are keyed by the day shown, which the daily, period and 4-week lists pass in. Another day starts with empty forms. The draft is dropped, not kept for when the owner comes back.
- The issue proposed a key on the whole list. That also replaces the checkboxes, and keyboard focus on a box must survive a change of day (`daily-checklist.test.tsx`).

## Verification

- New `frontend/src/checklist-drafts.test.tsx`: a typed amount and an open skip form are gone after "Previous day", and on a weekly list after midnight. Both tests fail without the change.
- The checklist, period and 4-week tests still pass, with lint and typecheck. The full suite runs in CI.
- No browser check: nothing looks different, and the tests cover the change of day.
