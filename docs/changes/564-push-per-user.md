# Push subscriptions follow the signed-in user (#564)

| File                                        | Change                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `backend/src/push-routes.ts`, `reminder.ts` | Use the per-user signatures of the shared Web Push module; only push service addresses are stored |
| `DELETE /api/push/subscriptions`            | Turns notifications off on every device of the account                                            |
| `frontend/src/reminder-section.tsx`         | "Turn off on all devices" button                                                                  |

No migration and no row changes: `push_subscriptions` already has `user_id` (migration 019).
