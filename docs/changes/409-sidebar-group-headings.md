# #409 Group headings in the desktop sidebar

- Issue: https://github.com/sirloinbh/plan-routine/issues/409 (last open task; the rest is in `409-menu-groups.md`)
- Branch: `feat/409-sidebar-groups`

## Changes

- `frontend/src/nav-order.ts`: `navOrder` puts each group's heading on its pages as the kit `NavItem.group` (design-system 1.7.0). The kit `AppShell` sidebar now shows Do, Plan and Review as headings (each a labelled group); Settings has no group and stays a plain item after them. The bottom tab bar and the More sheet are unchanged.
- Tests: `app.test.tsx` (the sidebar has the three named groups, each starting with the right page), `nav-order.test.ts` (grouped pages carry their heading, others none).

## Not done

- Needs a visual check of the sidebar at 1440 px and of the phone at 390 px.
