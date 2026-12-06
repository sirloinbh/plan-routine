# Make app-owned code compile under the strictest tsconfig preset (#407, part 1)

## Purpose

`@sirloinbh/tsconfig/strictest.json` (noUncheckedIndexedAccess, exactOptionalPropertyTypes, noImplicitOverride, noFallthroughCasesInSwitch, noPropertyAccessFromIndexSignature) is the target for #407. `backend/tsconfig.json` and `frontend/tsconfig.json` are centrally managed, so the app cannot extend the preset yet. This PR fixes the errors in app-owned files first; behavior does not change.

## Changes

- `process.env.X` and other index-signature reads use bracket access.
- Unchecked indexed reads got a real check (`if (!x)` and `??`) instead of `!`.
- New `backend/src/data/rows.ts` (`onlyRow`) throws when an INSERT or aggregate query returns no row. New `backend/test/must.ts` and `frontend/src/test/must.ts` (`must`) fail a test with a clear message instead of `!`.
- App-owned types and test write types spell `prop?: T | undefined` where undefined is meant; `fetch` init in `test/helpers.ts` omits undefined keys.

## Not in this PR

- Extending the preset in the two tsconfig files: needs a central switch (project-standards).
- About 197 errors in centrally managed files (`backend/src/standard/**`, `frontend/src/lib/*`, `frontend/src/components/ui/**`) and 8 app-owned lines that depend on their types (`ai-tools.ts`, `app.ts`, `server.ts`, two tests).

## Verification

- `npm run check` (see the PR body).
