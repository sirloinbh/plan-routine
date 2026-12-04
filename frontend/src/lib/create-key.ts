import { useState } from 'react';

import { createRetryKeys } from './retry-keys';

/**
 * The `Idempotency-Key` header for a create request (#405, project-standards docs/idempotency.md), on top of the
 * shared `createRetryKeys`. One key belongs to one request body: a retry of the same body (a double tap, a lost
 * answer) sends the same key, so the server answers with the first result instead of adding a second record. A
 * changed body gets a new key, because the server refuses one key with two different bodies. Call `done` after the
 * create succeeds, so the next record is a new action.
 */
export function useCreateKey() {
  const [keys] = useState(() => createRetryKeys());
  return {
    headersFor: (body: unknown): Record<string, string> => ({
      'Idempotency-Key': keys.keyFor(JSON.stringify(body)),
    }),
    done: () => keys.answered(),
  };
}
