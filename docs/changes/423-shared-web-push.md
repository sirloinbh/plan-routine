# #423 Use the shared Web Push module

`reminder.ts` and `push-routes.ts` now use `backend/src/standard/web-push.ts` (project-standards#1315, enabled for this app in #1423) instead of their own copies.

## Change

| File                                                           | Content                                                                                                                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `backend/src/reminder.ts`                                      | Removed the VAPID, sender, send-with-deadline, device list and send-loop code. The reminder builds a `PushMessage` (`reminderMessage`) and calls `listSubscriptions` and `sendToAll` |
| `backend/src/push-routes.ts`                                   | Test push uses `sendToAll` with `testMessage`; unsubscribing uses `removeSubscription`. The routes, answers and the 20-device limit are unchanged                                    |
| `backend/src/server.ts`, `app.ts`                              | Import `vapidFromEnv`, `createSender(vapid, webpush)` and the types from the module                                                                                                  |
| `backend/test/reminder.test.ts`, `db-push.integration.test.ts` | Follow the new names; the per-device timeout test lives in the central module tests                                                                                                  |

## Notes

- The `push_subscriptions` table and the Settings screen are unchanged. The shared routes (`registerPushRoutes`) are not used because the Settings screen relies on this app's own `/api/push/*` answers and the device limit.
- Logging changed: a failed send logs the error message (no endpoint) instead of the status code.
