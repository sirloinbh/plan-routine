// Managed file. Edit it in sirloinbh/project-standards templates/web-push/backend/src/standard/
// Shared Web Push for the apps (#1315): VAPID keys from the environment, the subscription table, a send to one user's
// subscribed devices with a deadline, and the routes the settings screen needs. The app installs the `web-push`
// package itself and passes its `sendNotification` in; this file imports only types, so the central repository tests
// it with a fake and it does not pin a web-push version. Docs: docs/web-push.md in project-standards.
//
//   const vapid = vapidFromEnv();                                  // VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
//   const send = createSender(vapid, { sendNotification, setVapidDetails });  // import { sendNotification, setVapidDetails } from 'web-push' (no default export in ESM)
//   registerPushRoutes(app, { db: pool, vapid, send });             // under /api, so app.use('/api', auth) guards them
//   const result = await sendToUser(pool, userId, send, { title: 'Routines', body: '2 left today', url: '/' });
//
// Every subscription belongs to one user (`user_id`, row-level security, docs/user-data.md). The routes take the user
// from the sign-in (`req.user.id`); a job names the user it sends to.
import type { Express, Request, Response } from 'express';

/** The keys come from the environment only (SSM `/sirloinbh/shared/web-push-vapid-*-key`, ADR-0014), never the repo. */
export type VapidConfig = { publicKey: string; privateKey: string; subject: string };
export type PushTarget = { endpoint: string; keys: { p256dh: string; auth: string } };
/** Sends one payload. Rejects with `statusCode` 404 or 410 when the push service says the subscription is gone. */
export type SendPush = (target: PushTarget, payload: string) => Promise<void>;
type PushClient = {
  query: (text: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
};
/** What `new Pool()` of `pg` offers, so a test can pass a fake. */
export type PushDb = {
  connect: () => Promise<PushClient & { release: () => void }>;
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
  user_id text NOT NULL,
  endpoint text NOT NULL CHECK (char_length(endpoint) BETWEEN 1 AND 2048),
  p256dh text NOT NULL CHECK (char_length(p256dh) BETWEEN 1 AND 512),
  auth text NOT NULL CHECK (char_length(auth) BETWEEN 1 AND 512),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, endpoint)
);
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_subscriptions_user_isolation ON push_subscriptions;
CREATE POLICY push_subscriptions_user_isolation ON push_subscriptions
  USING (user_id = current_setting('app.user_id', true))
  WITH CHECK (user_id = current_setting('app.user_id', true));`;

/** How many devices one user can subscribe. */
export const MAX_SUBSCRIPTIONS_PER_USER = 20;
/** The push services of the browsers. A leading dot means any host under that domain. */
export const PUSH_SERVICE_HOSTS = [
  'fcm.googleapis.com',
  'jmt17.google.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  '.push.apple.com',
  '.notify.windows.com',
];

/** True for an https URL of a known push service. The server sends requests to it, so no other address is stored. */
export function isPushServiceUrl(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || url.password !== '') {
    return false;
  }
  return PUSH_SERVICE_HOSTS.some((host) =>
    host.startsWith('.') ? url.hostname.endsWith(host) : url.hostname === host,
  );
}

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

/** The JSON the service worker's `push` handler reads (`{ title, body, url, tag }`). Long text is cut; `url` stays on this origin. */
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
  if (!isPushServiceUrl(endpoint)) return undefined;
  if (typeof keys !== 'object' || keys === null) return undefined;
  const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown };
  if (typeof p256dh !== 'string' || p256dh.length < 1 || p256dh.length > 512) return undefined;
  if (typeof auth !== 'string' || auth.length < 1 || auth.length > 512) return undefined;
  return { endpoint, keys: { p256dh, auth } };
}

/**
 * Runs `work` in one transaction with `app.user_id` set, which the row-level security of the table reads. The queries
 * also name the user, because a database role that skips row-level security must not see other users' rows either.
 */
async function asUser<T>(db: PushDb, userId: string, work: (client: PushClient) => Promise<T>) {
  if (!userId) throw new Error('a push subscription needs a user id');
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT set_config($1, $2, true)', ['app.user_id', userId]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** False when this would be a new device above MAX_SUBSCRIPTIONS_PER_USER; a known one always refreshes its keys. */
export async function saveSubscription(
  db: PushDb,
  userId: string,
  target: PushTarget,
): Promise<boolean> {
  const { rows } = await asUser(db, userId, (client) =>
    client.query(
      `INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth)
       SELECT $1, $2, $3, $4
       WHERE EXISTS (SELECT 1 FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2)
          OR (SELECT count(*) FROM push_subscriptions WHERE user_id = $1) < $5
       ON CONFLICT (user_id, endpoint) DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, updated_at = now()
       RETURNING endpoint`,
      [userId, target.endpoint, target.keys.p256dh, target.keys.auth, MAX_SUBSCRIPTIONS_PER_USER],
    ),
  );
  return rows.length > 0;
}

export async function removeSubscription(
  db: PushDb,
  userId: string,
  endpoint: string,
): Promise<void> {
  await asUser(db, userId, (client) =>
    client.query('DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint = $2', [
      userId,
      endpoint,
    ]),
  );
}

/** Every device of one user, or every one but `except` (the device the user is holding). Returns how many went. */
export async function removeAllSubscriptions(
  db: PushDb,
  userId: string,
  except?: string,
): Promise<number> {
  const { rows } = await asUser(db, userId, (client) =>
    client.query(
      'DELETE FROM push_subscriptions WHERE user_id = $1 AND endpoint IS DISTINCT FROM $2 RETURNING endpoint',
      [userId, except ?? null],
    ),
  );
  return rows.length;
}

export async function listSubscriptions(db: PushDb, userId: string): Promise<PushTarget[]> {
  const { rows } = await asUser(db, userId, (client) =>
    client.query(
      'SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1 ORDER BY created_at',
      [userId],
    ),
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
 * Sends one message to every subscription of one user. A subscription the push service no longer knows (404, 410) is
 * deleted; any other failure is counted and logged without the endpoint, and the loop goes on.
 */
export async function sendToUser(
  db: PushDb,
  userId: string,
  send: SendPush,
  message: PushMessage,
  options: { timeoutMs?: number; log?: (line: string) => void } = {},
): Promise<SendResult> {
  const payload = pushPayload(message);
  const result: SendResult = { sent: 0, removed: 0, failed: 0 };
  for (const target of await listSubscriptions(db, userId)) {
    try {
      await sendWithin(send, target, payload, options.timeoutMs ?? SEND_TIMEOUT_MS);
      result.sent += 1;
    } catch (error) {
      if (isGone(error)) {
        await removeSubscription(db, userId, target.endpoint);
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
 * `DELETE /api/push/subscription` (`{ endpoint }`), `DELETE /api/push/subscriptions` (all of the caller's devices, or all
 * but `{ except }`) and `POST /api/push/test` (sends a test message to the caller's
 * devices). Register them after `app.use('/api', auth)` and `express.json()`: all but the first answer 401 without
 * `req.user.id`.
 */
export function registerPushRoutes(app: Express, options: PushRoutesOptions): void {
  const { db, vapid, send, log } = options;
  const off = (res: Response) =>
    res.status(503).json({ error: 'Push notifications are not set up on the server' });
  const signedOut = (res: Response) => res.status(401).json({ error: 'Sign in required' });
  const userOf = (req: Request): string | undefined => {
    const id = (req as { user?: { id?: unknown } }).user?.id;
    return typeof id === 'string' && id !== '' ? id : undefined;
  };

  app.get('/api/push/config', (_req: Request, res: Response) => {
    res.json({ enabled: Boolean(vapid), publicKey: vapid?.publicKey ?? null });
  });

  app.put('/api/push/subscription', async (req: Request, res: Response, next) => {
    if (!vapid) return off(res);
    const userId = userOf(req);
    if (!userId) return signedOut(res);
    const target = parseSubscription(req.body);
    if (!target) return res.status(400).json({ error: 'That is not a push subscription' });
    try {
      if (!(await saveSubscription(db, userId, target))) {
        return res.status(400).json({
          error: `At most ${MAX_SUBSCRIPTIONS_PER_USER} devices can be subscribed`,
        });
      }
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/push/subscription', async (req: Request, res: Response, next) => {
    const userId = userOf(req);
    if (!userId) return signedOut(res);
    const endpoint = (req.body as { endpoint?: unknown } | undefined)?.endpoint;
    if (typeof endpoint !== 'string' || !endpoint || endpoint.length > 2048) {
      return res.status(400).json({ error: 'Send the endpoint to remove' });
    }
    try {
      await removeSubscription(db, userId, endpoint);
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.delete('/api/push/subscriptions', async (req: Request, res: Response, next) => {
    const userId = userOf(req);
    if (!userId) return signedOut(res);
    const except = (req.body as { except?: unknown } | undefined)?.except;
    if (except !== undefined && (typeof except !== 'string' || !except || except.length > 2048)) {
      return res.status(400).json({ error: 'Send the endpoint to keep, or nothing' });
    }
    try {
      res.json({ removed: await removeAllSubscriptions(db, userId, except) });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/push/test', async (req: Request, res: Response, next) => {
    if (!vapid || !send) return off(res);
    const userId = userOf(req);
    if (!userId) return signedOut(res);
    try {
      res.json(
        await sendToUser(
          db,
          userId,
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
