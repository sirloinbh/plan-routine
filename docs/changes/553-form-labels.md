# #553 Project link labels and larger review answers

- Issue: [#553](https://github.com/sirloinbh/plan-routine/issues/553)
- Branch: `feat/545-diary-date-and-form-labels`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

The project link form showed two empty boxes without a visible name, and the answers of the 12-week review were 20px high.

## Changes

- `frontend/src/project-links.tsx`: visible "Name" and "URL" labels, tied to their fields.
- `frontend/src/twelve-week.tsx`: each answer is at least 44px high, 48px on a touch screen, and the whole label can be tapped. The radio buttons stay, so an answer changed while saving is still ignored.

## Verification

- `project-links.test.tsx` finds the fields by their new labels. `twelve-week.test.tsx` passes unchanged.
- Chrome: the answers measure 48px high at 390x844 with touch and 44px at 1440x900. Neither page scrolls sideways.
