# #414 Diary save state and compact scores

- Issue: https://github.com/sirloinbh/plan-routine/issues/414
- Branch: `feat/414-diary-state`

## Changes

- `frontend/src/diary.tsx`: beside Save the state reads "You have unsaved changes · Draft kept on this device" while typing (or the existing warning that the draft could not be kept), and "Saved" after a save. The unsaved warning and Discard keep their behaviour. The Save row is the kit `StickyActionBar` (above the bottom tab bar on a phone).
- Mood and energy use the kit `ScoreField` (low and high labels as its description) in two columns from 640 px; the local `diary-scores.tsx` is removed. Focus after a refused save goes to the first radio of the named score.
- The character counter was already the kit Textarea `limit`, so it is unchanged.
- Test: `diary.test.tsx` checks the draft and Saved words.

## Not done

- Faces at the ends of the scale: the kit ScoreField only takes text labels, so the ends read "1 = low" and "5 = great".
- The Saved word is not a live region (the notice above already announces the save), so the kit `AutosaveIndicator` (which is one) is not used; two status regions made the screen read twice and broke tests.
- Needs a visual check at 390 px.
