# #551 A title per page, and focus on the new page

- Issue: [#551](https://github.com/sirloinbh/plan-routine/issues/551)
- Branch: `feat/551-page-titles`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

Every page shared one browser title, and after choosing a menu item a screen reader said nothing about the new page, because the focus stayed on the menu.

## Changes

- `frontend/src/page-arrival.ts`: each page sets its title, such as "Diary · Plan Routine". After a move to another page the focus goes to the page heading, or to the main area on the Level page, whose heading is a managed component without a focus target.
- The first page after loading the app leaves the focus alone. Going back keeps the scroll position. A move the unsaved-changes question holds back changes nothing until the owner leaves.
- A page chosen in the search or the More sheet opens while that dialog closes and returns the focus to its button. That one return goes to the new page instead. Any key or tap by the owner ends this, and so does one second.

## Tests

`frontend/src/app.test.tsx`: the titles, the focus after a menu link, the Level page, and a page chosen in the search.

## Checks

- Lint, formatting, type checks and the app tests pass locally. The full `npm run check` was not run (short of memory); CI runs it.
- The built app in headless Chrome with a fake API, at 390x844 and 1440x900: the title and the focus are right after a menu link, the search, the More sheet, the Level page and Back. After scrolling down, the heading is on screen below the top bar, and Tab goes on to the first control of the page. Not checked with a real screen reader.
