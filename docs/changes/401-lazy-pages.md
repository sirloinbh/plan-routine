# Lazy-load the pages (#401)

Part of the "Raise the engineering level" epic (project-standards#1329). Diary, the routine pages, Mandalart, Plans, Records, Stats, Weekly review, 12-week, Level and the Settings cards are separate chunks now; the start page stays in the entry bundle.

- `frontend/src/lib/lazy-page.tsx`: `lazyPage(load)` wraps `React.lazy`; after `preload()` has run the page renders at once.
- `frontend/src/pages.tsx`: the lazy pages and `preloadPages()`. `app.tsx` calls it when the browser is idle (a 2 s timer where `requestIdleCallback` is missing) and shows a loading skeleton inside `Suspense` meanwhile.
- The tests that open pages through the app preload the chunks once.
- Entry bundle: 553 kB (172 kB gzip) after; about 150 kB of page code (Level 36 kB, Routine list 18 kB, Mandalarts 13 kB and the other pages) moved into separate chunks. Today (the checklist and the 4-week reminder) stays in the entry bundle.
- Not done: a retry UI for a chunk that fails to load (the next navigation imports it again).
