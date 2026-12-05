# project-standards#1460 Routine messages through the shared Notice

Part of sirloinbh/project-standards#1460 (follows sirloinbh/study-log#633).

## Changes

- `frontend/src/routine-list.tsx`: `RoutineNotices` shows the routine screens' own message state (`status` or `alert`) through the shared `Notice`, with the state and the wording unchanged. Before, it kept its own pair of live-region divs.

## Left as they are

- `frontend/src/plans.tsx`: the delete dialog's alert is an inline span inside a `<p>` description (#380); a block `Notice` would be invalid HTML there.
- `frontend/src/app.tsx`: the page header always shows the connection status (it is not a message state).
- `frontend/src/sign-in.tsx`, the Level screens (managed files) and the loading regions.

## Verification

- Format, lint, typecheck pass; 775 frontend tests pass with no test change (this screen already had both live regions mounted).
