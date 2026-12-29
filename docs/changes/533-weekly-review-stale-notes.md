# The weekly review form follows the loaded notes (#533)

Issue: https://github.com/sirloinbh/plan-routine/issues/533

The form copied the notes into its own state once, and this week could be cached under two keys (`current`, and its date after Previous week then Next week). Opening the page again within the cache time showed an old copy that the fresh answer never replaced, and saving the untouched form wrote the old copy over the stored notes.

- `frontend/src/weekly-review.tsx`: a note shows its draft, or else the loaded text; nothing is copied. The draft holds only the note that was typed in, so the other one keeps following the server.
- This week always uses the `current` key: Next week goes back to it instead of asking for the week by date.
- After a save the answer's notes are written to the cached week, so they stay on screen when the reload after the save fails.

## Verification

- `frontend/src/weekly-review.test.tsx`: previous, next, save, leave and return shows the saved notes; notes changed elsewhere reach the untouched field while typed text stays; saved notes stay when the reload fails.
