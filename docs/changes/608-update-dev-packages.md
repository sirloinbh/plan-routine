# #608 Update flagged development packages

- Issue: [#608](https://github.com/sirloinbh/plan-routine/issues/608)
- Branch: `chore/608-update-dev-packages`

## Changes — 2026-12-30

| Package                                                       | Before | After   |
| ------------------------------------------------------------- | ------ | ------- |
| minimatch                                                     | 11.0.4 | 11.0.13 |
| @isaacs/nonrecursive-glob-match (needed by minimatch 11.0.13) | 1.0.3  | 1.1.0   |
| parse5                                                        | 8.0.1  | 8.1.1   |
| entities (needed by parse5 8.1.1)                             | 8.1.0  | 9.0.0   |
| semver (two copies under `@babel`)                            | 6.3.1  | 6.3.2   |

- `package.json`: the `minimatch` override moves from 11.0.4 to 11.0.13. `package-lock.json`: the entries above.
- `docs/next-steps/README.md`: the line about the override now says why it is still there and points to #612.
- The owner said yes to exactly these versions on 2026-12-30. The answer is recorded on the issue.
- All of them are development packages. The deployed app does not contain them, and no app code changed.

## Verification

- Lockfile diff: only the entries in the table changed. `npm install --package-lock-only --ignore-scripts` afterwards left the file unchanged, so npm needs no other package to move.
- `npm audit --package-lock-only`: one finding is left, the minimatch advisory of 2026-12-30 ([GHSA-p9q2-3w37-w9wr](https://github.com/advisories/GHSA-p9q2-3w37-w9wr), moderate, fixed in 11.0.25). #612 handles it. The earlier findings are gone.
- `npm run check` was not run in full locally because the PC is short of memory. The PR's CI runs it.
