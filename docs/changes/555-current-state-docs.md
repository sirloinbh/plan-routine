# Project skills and next steps match the app (#555)

## Purpose

Agents read the project skills and `docs/next-steps/README.md` first. Both described an older app: no Playwright, no sign-in, no restore, migrations up to 016 and a menu without Level.

## Changes

- `skills/plan-routine-testing`: browser tests use Playwright with axe. `skills/plan-routine-foundation`: the sign-in and per-user data. `skills/plan-routine-implementation`: the sentence about the removed subtree script is gone. Copies synced with `npm run skills:sync`.
- `AGENTS.project.md`: one rule about the sign-in and per-user data, because the managed `AGENTS.md` still says there is no login.
- `docs/next-steps/README.md`: rewritten to what the app does today and the rules that are easy to break, with links to the change records. The list of finished cards and the closed notes of November are gone; the daily records and the issue list have them.
- `docs/daily/2026-12-30.md`: the summary of today.

## Checks

- Formatting, the skill copy check and the standards check pass. Every relative link in the changed documents points to a file.
- No app test: only documents changed.
