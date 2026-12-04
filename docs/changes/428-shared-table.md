# #428 Use the shared Table

Part of project-standards#1177 (second round). The weekly mood table uses the kit `Table` components.

## Change

| File                          | Content                                                                                                                                                                                                   |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/mood-stats.tsx` | `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`; the kit table is its own labelled, focusable scroll region, so the local wrapper divs are gone; wide tables keep their `min-w` |

## Notes

- The tables now have the kit border, header background and padding (visual change; names and texts are unchanged).
