# #415 Edit a Mandalart cell in a bottom sheet

- Issue: https://github.com/sirloinbh/plan-routine/issues/415
- Branch: `feat/415-mandalart-sheet`

## Changes

- `frontend/src/mandalart-grid.tsx`: with `onCellChange` (the editor's preview) each cell is a button that opens the kit bottom `Sheet`: the block name, the whole text of the cell (the grid clips it to four lines), a field to edit it, and Previous cell and Next cell through the nine cells of the block in order. The centre of an outer block edits its sub-goal (block 4), as the form does. The read-only grid is unchanged.
- `frontend/src/mandalart-editor.tsx` passes `setCell` to the preview grid.
- Test: `mandalarts.test.tsx` (open, full text, edit, step to the end and back).

## Not done

- `inline-edit`: the kit one saves on Enter or blur for one saved field; here the text is part of one form saved together, so a plain field is used and the text changes at once.
- `expand-collapse-motion`: the block already opens as a dialog and the sheet slides in with the kit's `motion-reduce` rule; no extra motion was added.
- Needs a check on a real 390 px screen (keyboard over the sheet).
