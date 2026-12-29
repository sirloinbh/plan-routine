# A failed reload keeps the Mandalart editor open (#532)

Issue: https://github.com/sirloinbh/plan-routine/issues/532

Coming back to the tab reloads the Mandalart in the background. When that reload failed, for example during a deploy, the page showed the error screen instead of the editor, and the typed cells were lost. The list did the same and closed the New Mandalart dialog.

- `frontend/src/mandalarts.tsx`: the error screen shows only when nothing is loaded. Otherwise the error is a notice above the content, on the list, the grid and the editor.
- `frontend/src/mandalart-editor.tsx`: a save puts its answer in the cache. Without that, a save whose reload fails would leave the older copy on screen, and the next edit would start from it.
- The reload is not paused while editing: it never touches the typed cells, and pausing it would also skip the reload after a save.

## Verification

- `frontend/src/mandalart-editor.test.tsx`: the typed text stays after a failed reload, a save whose reload fails shows the saved grid, and the New Mandalart dialog stays open with its title.
- `frontend/src/mandalarts.test.tsx` (unchanged): a failed first load still shows the error with Try again.
