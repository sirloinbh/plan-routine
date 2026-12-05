# Routine list, checklist and goal links write through useApiMutation (#402)

## Purpose

`use-routine-list.ts`, `use-checklist.ts` and `goal-routine-links.tsx` called `requestJson` directly for their writes. Every other screen already writes through `useApiMutation`.

## Changes

| File                                       | Change                                                                                    |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `frontend/src/use-routine-list.ts`         | Create, rename, move, archive, schedule, amount and project link use one `useApiMutation` |
| `frontend/src/use-checklist.ts`            | Check toggle, skip and amount saves use one `useApiMutation`                              |
| `frontend/src/goal-routine-links.tsx`      | The goal-routine save uses `useApiMutation`                                               |
| `frontend/src/goal-routine-links.test.tsx` | Renders with the shared `test/render` helper, which provides the query client             |

## Decisions

- `frontend/src/lib/query.ts` is a centrally managed file, so it is not edited. The generic `useApiMutation<unknown, ApiRequest>((request) => request)` pattern of `twelve-week.tsx` and `project-links.tsx` is reused; no option was missing.
- The reload after a failed write (a 404 means a stale list) and the checklist's `pending` overlay, stale-load reload and midnight rollover are kept as they were: they cover the failure path, which `invalidate` (success only) does not. The focus moves in `focus-moves.ts` are unchanged.
- Reads (`loadOptions` in goal links) stay on `requestJson`; only writes moved.

## Verification

- `npm run check` (results in the PR).
