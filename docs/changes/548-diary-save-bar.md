# #548 The diary Save bar stays above the tab bar up to 768px

- Issue: [#548](https://github.com/sirloinbh/plan-routine/issues/548)
- Branch: `fix/548-diary-save-bar`
- Date: 2026-12-30 (Asia/Seoul)

## Purpose

The diary's sticky Save bar dropped its offset at 640px, but the phone tab bar stays until 768px. Between the two widths the tab bar covered Save and Discard, and a tap there opened another page.

## Changes

- `frontend/src/diary.tsx`: the offset lasts until `md` (768px), like the tab bar.

## Tests

- `e2e/diary-save-bar.spec.ts`: at 390, 700 and 767px the Save button ends above the tab bar.

## Checks

- Lint, formatting and type checks pass locally. The e2e run needs a database, so it runs in CI.
- The built app in headless Chrome with a fake API: at 390, 700 and 767px Save ends at 776px and the tab bar starts at 788px; with the old offset at 700px Save ended at 832px, under the tab bar. At 768 and 1440px there is no tab bar and the bar sits at the bottom edge.
