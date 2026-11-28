# Load the standard test setup so screen tests wait 8 seconds (#377)

## Purpose

`frontend/src/test/setup.ts` was an older copy of the managed `standard-setup.ts` and never imported it. So `findBy*` and `waitFor` kept Testing Library's 1 s default, and a slow query over a big page failed a test at random (#369). The standard says the app's `setup.ts` starts with `import './standard-setup';`.

## Changes

| File                              | Change                                                                                                                       |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/test/setup.ts`      | now only `import './standard-setup';` (jest-dom, matchMedia and ResizeObserver stand-ins, 8 s wait, cleanup after each test) |
| `frontend/src/routines.test.tsx`  | removed its own 10 s `asyncUtilTimeout` override and the unused `configure` import; the standard 8 s is used                 |
| `frontend/src/test/setup.test.ts` | new: fails if the standard setup is not loaded (wait is not 8 s, or the jsdom stand-ins are missing)                         |

## Decisions

- The user chose to load the standard setup (via the coordinator) rather than leave `setup.ts` alone. `standard-setup.ts` itself is unchanged (managed file).
- The 10 s in `routines.test.tsx` was not the same as the standard's 8 s, but nothing needs the extra 2 s: the file passed 3 runs under 32 busy processes on 8 cores. Per-file `configure({ reactStrictMode })` calls in other tests are unrelated and stay.
- The old `setup.ts` had no `ResizeObserver` stand-in; the standard one adds it, which no test relied on being absent.

## Verification

- Full frontend suite in `npm run check`: 723 tests passed, 3 skipped, including the 2 new tests (721 passed before they were added).
- The new `setup.test.ts` fails (2 of 2) against the old `setup.ts` and passes with the change.
- `npm run check` and `npm run standards:check`: see the PR.
