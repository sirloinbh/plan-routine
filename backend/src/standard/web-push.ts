// Managed file. Edit it in sirloinbh/project-standards templates/web-push/backend/src/standard/
// Shared Web Push for the apps (#1315): VAPID keys from the environment, the subscription table, a send to every
// subscribed device with a deadline, and the four routes the settings screen needs. The app installs the `web-push`
// package itself and passes its `sendNotification` in; this file imports only types, so the central repository tests
// it with a fake and it does not pin a web-push version. Docs: docs/web-push.md in project-standards.
//
//   const vapid = vapidFromEnv();                                  // VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
//   const send = createSender(vapid, { sendNotification, setVapidDetails });  // import { sendNotification, setVapidDetails } from 'web-push' (no default export in ESM)
//   registerPushRoutes(app, { db: pool, vapid, send });             // under /api, so app.use('/api', auth) guards them
//   const result = await sendToAll(pool, send, { title: 'Routines', body: '2 left today', url: '/' });
import type { Express, Request, Response } from 'express';

/** The keys come from the environment only (SSM `/sirloinbh/shared/web-push-vapid-*-key`, ADR-0014), never the repo. */
export type VapidConfig = { publicKey: string; privateKey: string; subject: string };
export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } };
/** Sends one payload. Rejects with `statusCode` 404 or 410 when the push service says the subscription is gone. */
export type SendPush = (target: PushTarget, payload: string) => Promise<void>;
/** What `new Pool()` of `pg` offers, so a test can pass a fake. */
export type PushDb = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};
/** The part of the `web-push` package this file calls. */
export type WebPushLib = {
  setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
  sendNotification: (
    target: PushTarget,
    payload: string,
    options?: Record<string, unknown>,
  ) => Promise<unknown>;
};
export type PushMessage = { title: string; body: string; url?: string; tag?: string };

/** The `push_subscriptions` table. Put it in the app's own next migration; it is safe to run twice. */
export const PUSH_SUBSCRIPTIONS_SQL = `CREATE TABLE IF NOT EXISTS push_subscriptions (
  endpoint text PRIMARY KEY CHECK (char_length(endpoint) BETWEEN 1 AND 2048),
  p256dh text NOT NULL CHECK (char_length(p256dh) BETWEEN 1 AND 512),
  auth text NOT NULL CHECK (char_length(auth) BETWEEN 1 AND 512),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);`;

/** A push service that does not answer in this time counts as a failed send, so one stuck device cannot hold the rest. */
export const SEND_TIMEOUT_MS = 10_000;
/** A notification that arrives hours late is noise: the push service drops it after this many seconds. */
export const PUSH_TTL_SECONDS = 6 * 60 * 60;
const MAX_TITLE = 100;
const MAX_BODY = 300;

/** All three values, or `undefined`: push is then off and nothing else changes. */
export function vapidFromEnv(
  env: Record<string, string | undefined> = process.env,
): VapidConfig | undefined {
  const publicKey = env['VAPID_PUBLIC_KEY']?.trim();
  const privateKey = env['VAPID_PRIVATE_KEY']?.trim();
  const subject = env['VAPID_SUBJECT']?.trim();
  if (!publicKey || !privateKey || !subject) return undefined;
  return { publicKey, privateKey, subject };
}

/** The real sender. Throws at once for a malformed key or subject, so the server can log it and stay off. */
export function createSender(vapid: VapidConfig, lib: WebPushLib): SendPush {
  lib.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  return async (target, payload) => {
    await lib.sendNotification(target, payload, {
      TTL: PUSH_TTL_SECONDS,
      timeout: SEND_TIMEOUT_MS,
    });
  };
}

/** The JSON the service worker's `push` handler reads (`{ title, body, url }`). Long text is cut; `url` stays on this origin. */
export function pushPayload(message: PushMessage): string {
  const url =
    typeof message.url === 'string' && message.url.startsWith('/') && !message.url.startsWith('//')
      ? message.url
      : '/';
  return JSON.stringify({
    title: message.title.slice(0, MAX_TITLE),
    body: message.body.slice(0, MAX_BODY),
    url,
    ...(message.tag ? { tag: message.tag.slice(0, 64) } : {}),
  });
}

/** A browser `PushSubscription.toJSON()` checked field by field; `undefined` when it is not one. */
export function parseSubscription(value: unknown): PushTarget | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { endpoint, keys } = value as { endpoint?: unknown; keys?: unknown };
  if (typeof endpoint !== 'string' || endpoint.length < 1 || endpoint.length > 2048)
    return undefined;
  try {
    // Only an https push service URL is stored: the server will send to it later.
    if (new URL(endpoint).protocol !== 'https:') return undefined;
  } catch {
    return undefined;
  }
  if (typeof keys !== 'object' || keys === null) return undefined;
  const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown };
  if (typeof p256dh !== 'string' || p256dh.length < 1 || p256dh.length > 512) return undefined;
  if (typeof auth !== 'string' || auth.length < 1 || auth.length > 512) return undefined;
  return { endpoint, keys: { p256dh, auth } };
}

export async function saveSubscription(db: PushDb, target: PushTarget): Promise<void> {
  await db.query(
    `INSERT INTO push_subscriptions (endpoint, p256dh, auth) VALUES ($1, $2, $3)
     ON CONFLICT (endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, updated_at = now()`,
    [target.endpoint, target.keys.p256dh, target.keys.auth],
  );
}

export async function removeSubscription(db: PushDb, endpoint: string): Promise<void> {
  await db.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
}

export async function listSubscriptions(db: PushDb): Promise<PushTarget[]> {
  const { rows } = await db.query(
    'SELECT endpoint, p256dh, auth FROM push_subscriptions ORDER BY created_at',
  );
  return rows.map((r) => ({
    endpoint: String(r['endpoint']),
    keys: { p256dh: String(r['p256dh']), auth: String(r['auth']) },
  }));
}

/** Rejects (with no `statusCode`) when `send` takes longer than `ms`. */
async function sendWithin(send: SendPush, target: PushTarget, payload: string, ms: number) {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('the push service did not answer in time')), ms);
  });
  try {
    await Promise.race([send(target, payload), late]);
  } finally {
    clearTimeout(timer);
  }
}

const isGone = (error: unknown) => {
  const status = (error as { statusCode?: unknown } | null)?.statusCode;
  return status === 404 || status === 410;
};

export type SendResult = { sent: number; removed: number; failed: number };

/**
 * Sends one message to every stored subscription. A subscription the push service no longer knows (404, 410) is
 * deleted; any other failure is counted and logged without the endpoint, and the loop goes on.
 */
export async function sendToAll(
  db: PushDb,
  send: SendPush,
  message: PushMessage,
  options: { timeoutMs?: number; log?: (line: string) => void } = {},
): Promise<SendResult> {
  const payload = pushPayload(message);
  const result: SendResult = { sent: 0, removed: 0, failed: 0 };
  for (const target of await listSubscriptions(db)) {
    try {
      await sendWithin(send, target, payload, options.timeoutMs ?? SEND_TIMEOUT_MS);
      result.sent += 1;
    } catch (error) {
      if (isGone(error)) {
        await removeSubscription(db, target.endpoint);
        result.removed += 1;
      } else {
        result.failed += 1;
        options.log?.(
          `push send failed: ${error instanceof Error ? error.message.slice(0, 200) : 'unknown error'}`,
        );
      }
    }
  }
  return result;
}

export type PushRoutesOptions = {
  db: PushDb;
  /** `undefined` turns push off: the config route says so and the other routes answer 503. */
  vapid: VapidConfig | undefined;
  send?: SendPush;
  log?: (line: string) => void;
};

/**
 * `GET /api/push/config` → `{ enabled, publicKey }`, `PUT /api/push/subscription` (a `PushSubscription.toJSON()`),
 * `DELETE /api/push/subscription` (`{ endpoint }`) and `POST /api/push/test` (sends a test message to every device).
 * Register them after `app.use('/api', auth)` and `express.json()`.
 */
export function registerPushRoutes(app: Express, options: PushRoutesOptions): void {
  const { db, vapid, send, log } = options;
  const off = (res: Response) =>
    res.status(503).json({ error: 'Push notifications are not set up on the server' });

  app.get('/api/push/config', (_req: Request, res: Response) => {
    res.json({ enabled: Boolean(vapid), publicKey: vapid?.publicKey ?? null });
  });

  app.put('/api/push/subscription', async (req: Request, res: Response, next) => {
    if (!vapid) return off(res);
    const target = parseSubscription(req.body);
    if (!target) return res.status(400).json({ error: 'That is not a push subscription' });
    try {
      await saveSubscription(db, target);
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/push/subscription', async (req: Request, res: Response, next) => {
    const endpoint = (req.body as { endpoint?: unknown } | undefined)?.endpoint;
    if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 2048) {
      return res.status(400).json({ error: 'Send the endpoint to remove' });
    }
    try {
      await removeSubscription(db, endpoint);
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/push/test', async (_req: Request, res: Response, next) => {
    if (!vapid || !send) return off(res);
    try {
      res.json(
        await sendToAll(
          db,
          send,
          { title: 'Test notification', body: 'Notifications work on this device.', url: '/' },
          log ? { log } : {},
        ),
      );
    } catch (error) {
      next(error);
    }
  });
}
