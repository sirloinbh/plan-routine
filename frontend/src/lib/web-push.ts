// Managed file. Edit it in sirloinbh/project-standards templates/web-push/frontend/src/lib/
// Browser side of the shared Web Push (#1315): ask permission, subscribe through the service worker, and tell the server.
// It uses only browser APIs and lib/api; the server routes are in backend/src/standard/web-push.ts. Docs: docs/web-push.md.
//
//   const config = await pushConfig();                    // { enabled, publicKey }
//   if (pushSupported() && config.enabled) await enablePush(config.publicKey);
//   await disablePush();
//   await disablePushEverywhere();
import { RequestError, requestJson } from './api';

export type PushConfig = { enabled: boolean; publicKey: string | null };

/** A browser with a service worker, the Push API and notifications (iOS needs the app on the home screen first). */
export function pushSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    'serviceWorker' in navigator &&
    typeof window !== 'undefined' &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** The VAPID public key in base64url as the `applicationServerKey` bytes. */
export function urlBase64ToUint8Array(value: string): Uint8Array<ArrayBuffer> {
  const padded = value + '='.repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

// requestJson rejects with the server's message and reports a 401 to the sign-in gate.
function send<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  return requestJson<T>(path, { method, body });
}

export function pushConfig(): Promise<PushConfig> {
  return send<PushConfig>('GET', '/api/push/config');
}

/**
 * True when this device is subscribed, in the browser and on the server. The server can lose its row while the browser
 * keeps the subscription (the push service answered 410 once, or a database restore), so a subscription found here is
 * sent again (#1833). False when the server refuses it (400, too many devices). Call it only while push is enabled.
 */
export async function pushSubscribed(): Promise<boolean> {
  if (!pushSupported()) return false;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return false;
  try {
    await send('PUT', '/api/push/subscription', subscription.toJSON());
    return true;
  } catch (error) {
    if (error instanceof RequestError && error.status === 400) return false;
    throw error;
  }
}

/**
 * Asks for permission, subscribes this device and stores the subscription. Returns false when permission is refused. When
 * the server does not store it, a subscription made here is undone, so the device does not look subscribed.
 */
export async function enablePush(publicKey: string): Promise<boolean> {
  if (!pushSupported()) return false;
  if ((await Notification.requestPermission()) !== 'granted') return false;
  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));
  try {
    await send('PUT', '/api/push/subscription', subscription.toJSON());
  } catch (error) {
    if (!existing) await subscription.unsubscribe().catch(() => undefined);
    throw error;
  }
  return true;
}

/** Unsubscribes this device and removes it on the server. */
export async function disablePush(): Promise<void> {
  if (!pushSupported()) return;
  const registration = await navigator.serviceWorker.ready;
  const subscription = await registration.pushManager.getSubscription();
  if (!subscription) return;
  await send('DELETE', '/api/push/subscription', { endpoint: subscription.endpoint });
  await subscription.unsubscribe();
}

/**
 * "Turn off on all devices": removes every subscription of the signed-in user, this device included. With
 * `keepThisDevice` only the other devices go.
 */
export async function disablePushEverywhere(options: { keepThisDevice?: boolean } = {}): Promise<void> {
  const registration = pushSupported() ? await navigator.serviceWorker.ready : undefined;
  const subscription = await registration?.pushManager.getSubscription();
  const except = options.keepThisDevice ? subscription?.endpoint : undefined;
  await send('DELETE', '/api/push/subscriptions', except ? { except } : {});
  if (!options.keepThisDevice) await subscription?.unsubscribe();
}

/** How many devices a test reached: `removed` ones were gone and are deleted, `failed` ones may work later. */
export type PushTestResult = { sent: number; removed: number; failed: number };

/** Sends a test notification to every subscribed device. It succeeds with `sent: 0` when none was reached, so check it. */
export function sendTestPush(): Promise<PushTestResult> {
  return send<PushTestResult>('POST', '/api/push/test');
}
