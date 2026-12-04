# #431 Use the kit counter in LabeledTextarea

Part of project-standards#1177 (second round).

## Change

| File                                                               | Content                                                                                                                                                  |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `frontend/src/labeled-textarea.tsx`                                | Passes `limit` to the kit `Textarea`; the local counter is removed. The kit counter is linked with aria-describedby and adds "N over the limit" in words |
| `diary.test.tsx`, `twelve-week.test.tsx`, `weekly-review.test.tsx` | Counter text matched by prefix (`/^1001\/1000/`); the diary test allows the over-limit note to be marked invalid by the kit                              |
