# #409 Group the menu pages and give the phone a bottom tab bar

- Issue: https://github.com/sirloinbh/plan-routine/issues/409
- Branch: `feat/409-menu-groups`

## Changes

- `frontend/src/app.tsx`, `nav-order.ts`: the 13 pages are in three groups, Do (Today, Diary, Daily routines, Weekly routines, 4-week routines), Plan (Plans, 12-week routines, Mandalart) and Review (Records, Weekly review, Completion rates, Level), then Settings. The sidebar lists them in this order.
- `frontend/src/main-nav.tsx`: on a phone the shell runs with `navigation="bottom-tabs"` and the app mounts the kit `BottomTabBar` with four tabs (Today, Weekly routines, 12-week routines, Records) and a More button. More opens a bottom `Sheet` (safe area handled by the kit bar and sheet) with every page under its group heading; the current page is marked with `aria-current` in the bar and the sheet, and choosing a page closes the sheet. Any page is two taps away.
- Tests: `app.test.tsx` (order, four tabs, More sheet with the three headings and 13 links, navigating from it), `nav-order.test.ts`.

## Not done

- Group headings in the desktop sidebar: the kit `AppShell` sidebar takes a flat list and the file is managed, so headings need a kit change in design-system (an issue is filed there). Until then the sidebar shows the pages in group order without headings.
- Needs a visual check at 390 px.
