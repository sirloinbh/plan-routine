import { Router } from 'express';
import type { Pool } from 'pg';
import { z } from 'zod/v4';

import { countSubscriptions, upsertSubscription } from './data/push.js';
import {
  readReminderSetting,
  reminderTimePattern,
  testMessage,
  writeReminderSetting,
} from './reminder.js';
import { badRequest, requestBody } from './request-input.js';
import { HttpError } from './standard/http.js';
import {
  isPushServiceUrl,
  listSubscriptions,
  removeAllSubscriptions,
  removeSubscription,
  type SendPush,
  sendToUser,
  type VapidConfig,
} from './standard/web-push.js';
import { pushUserId } from './user-scope.js';

export const notSetUp = 'Push reminders are not set up on the server';
const maxSubscriptions = 20;
const tooMany = `At most ${maxSubscriptions} devices can be subscribed`;
export const noDevices = 'No device has notifications turned on';

export const settingsInput = z.object(
  {
    reminderOn: z.boolean({ error: 'Reminders must be on or off' }),
    reminderTime: z
      .string({ error: 'The reminder time must be text like 21:00' })
      .regex(reminderTimePattern, 'The reminder time must be from 00:00 to 23:59, like 21:00'),
  },
  badRequest,
);

const endpoint = z
  .string({ error: 'The subscription endpoint must be text' })
  .max(2048, 'The subscription endpoint must be 2048 characters or fewer')
  .refine((value) => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'The subscription endpoint must be an https:// URL');
const key = (label: string) =>
  z
    .string({ error: `${label} must be text` })
    .regex(/^[A-Za-z0-9_-]{1,512}$/, `${label} must be a base64url key`);

// The browser's PushSubscription.toJSON(); other fields (expirationTime) are ignored.
export const subscriptionInput = z.object(
  {
    // The server sends requests to this address, so only the browsers' push services are stored.
    endpoint: endpoint.refine(isPushServiceUrl, 'That is not the address of a push service'),
    keys: z.object(
      { p256dh: key('The p256dh key'), auth: key('The auth key') },
      { error: 'The subscription needs keys' },
    ),
  },
  badRequest,
);
export const unsubscribeInput = z.object({ endpoint }, badRequest);
export const unsubscribeAllInput = z.object({ except: endpoint.optional() }, badRequest);

export function pushRoutes(pool: Pool, vapid: VapidConfig | undefined, send?: SendPush) {
  const router = Router();

  const settings = async () => {
    const [setting, count] = await Promise.all([
      readReminderSetting(pool),
      countSubscriptions(pool),
    ]);
    return {
      pushEnabled: vapid !== undefined,
      ...setting,
      subscriptionCount: count,
    };
  };
  const count = () => countSubscriptions(pool);

  router.get('/public-key', (_req, res) => {
    res.json({ enabled: vapid !== undefined, publicKey: vapid?.publicKey ?? null });
  });

  router.get('/settings', async (_req, res) => {
    res.json(await settings());
  });

  // The whole setting at once, so repeating a request changes nothing. Allowed while push is not set up: it is only a
  // preference, kept for when the keys arrive.
  router.put('/settings', async (req, res) => {
    const input = settingsInput.parse(requestBody(req.body));
    await writeReminderSetting(pool, input);
    res.json(await settings());
  });

  router.put('/subscription', async (req, res) => {
    const input = subscriptionInput.parse(requestBody(req.body));
    if (!vapid) throw new HttpError(409, notSetUp);
    const stored = await upsertSubscription(
      pool,
      { endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth },
      maxSubscriptions,
    );
    if (!stored) throw new HttpError(400, tooMany);
    res.json({ subscribed: true, subscriptionCount: await count() });
  });

  router.delete('/subscription', async (req, res) => {
    const { endpoint: target } = unsubscribeInput.parse(requestBody(req.body));
    await removeSubscription(pool, pushUserId(), target);
    res.json({ subscribed: false, subscriptionCount: await count() });
  });

  // Every device of the signed-in user, or every one but `except`.
  router.delete('/subscriptions', async (req, res) => {
    const { except } = unsubscribeAllInput.parse(requestBody(req.body));
    const removed = await removeAllSubscriptions(pool, pushUserId(), except);
    res.json({ removed, subscriptionCount: await count() });
  });

  // #323: one test push to every subscribed device, now. It does not touch the daily reminder state.
  router.post('/test', async (_req, res) => {
    if (!vapid || !send) throw new HttpError(409, notSetUp);
    const devices = await listSubscriptions(pool, pushUserId());
    if (devices.length === 0) throw new HttpError(409, noDevices);
    res.json(await sendToUser(pool, pushUserId(), send, testMessage));
  });

  return router;
}
