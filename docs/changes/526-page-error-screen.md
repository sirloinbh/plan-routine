# A page that fails to load or render shows an error with Reload (#526)

Issue: https://github.com/sirloinbh/plan-routine/issues/526

Every merge deploys, and the new web container no longer has the old page chunks. A tab left open across a deploy failed to load the next page, React removed the whole app, and the screen went white with no menu.

- `frontend/src/page-error-boundary.tsx` (new): around the pages, inside the app shell. It shows the shared `ErrorState` with a Reload button and leaves the menu usable. Opening another page clears it.
- `frontend/src/lib/lazy-page.tsx`: `React.lazy` keeps a failed import for good, so a failed page gets a new one once the error screen is up. Opening that page again tries again.
- **The app does not reload by itself.** Reload is a button, so a page that keeps failing cannot reload in a loop.

## Verification

- `frontend/src/page-error-boundary.test.tsx` (new): a rejected import shows the error and Reload and is asked for once; another page clears the error; the failed page loads on a second visit; an error while rendering shows the same screen; in the whole app the menu still works.
