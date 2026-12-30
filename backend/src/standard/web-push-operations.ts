// Managed file. Edit it in sirloinbh/project-standards templates/web-push/backend/src/standard/
// The API document entries of the Web Push routes (standard/web-push.ts), with the answers they send (#1926).
//
//   export const operations = { ...pushOperations, ... };   // in backend/src/openapi.ts
import { z } from 'zod/v4';

import type { Operation } from './openapi.js';

const done: Operation['response'] = ['PushDone', z.object({ ok: z.literal(true) })];

export const pushOperations: Record<string, Operation> = {
  'GET /api/push/config': {
    summary: 'Tell whether Web Push is set up and give the VAPID public key the browser subscribes with',
    response: ['PushConfig', z.object({ enabled: z.boolean(), publicKey: z.string().nullable() })],
    status: [200],
  },
  'PUT /api/push/subscription': {
    summary: 'Save this browser as a Web Push device (a PushSubscription.toJSON() with an https endpoint)',
    response: done,
    status: [200, 400, 503],
  },
  'DELETE /api/push/subscription': {
    summary: 'Remove a Web Push device by its endpoint ({ endpoint })',
    response: done,
    status: [200, 400],
  },
  'DELETE /api/push/subscriptions': {
    summary: 'Remove every Web Push device of the signed-in user, or every one but `except`',
    response: ['PushRemoved', z.object({ removed: z.int() })],
    status: [200, 400],
  },
  'POST /api/push/test': {
    summary: 'Send a test notification to every device of the signed-in user',
    response: ['PushSent', z.object({ sent: z.int(), removed: z.int(), failed: z.int() })],
    status: [200, 503],
  },
};
