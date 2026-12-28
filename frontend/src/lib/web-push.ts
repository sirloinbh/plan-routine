// Managed file. Edit it in sirloinbh/project-standards templates/web-push/frontend/src/lib/
// Browser side of the shared Web Push (#1315): ask permission, subscribe through the service worker, and tell the server.
// It uses only browser APIs and `fetch`; the server routes are in backend/src/standard/web-push.ts. Docs: docs/web-push.md.
//
//   const config = await pushConfig();                    // { enabled, publicKey }
//   if (pushSupported() && config.enabled) await enablePush(config.publicKey);
//   await disablePush();
//   await disablePushEverywhere();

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

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response;
}

export async function pushConfig(): Promise<PushConfig> {
  const response = await send('GET', '/api/push/config');
  return (await response.json()) as PushConfig;
}

/** True when this device is subscribed right now. */
export async function pushSubscribed(): Promise<boolean> {
  if (!pushSupported()) return false;
  const registration = await navigator.serviceWorker.ready;
  return (await registration.pushManager.getSubscription()) !== null;
}

/** Asks for permission, subscribes this device and stores the subscription. Returns false when permission is refused. */
export async function enablePush(publicKey: string): Promise<boolean> {
  if (!pushSupported()) return false;
  if ((await Notification.requestPermission()) !== 'granted') return false;
  const registration = await navigator.serviceWorker.ready;
  const subscription =
    (await registration.pushManager.getSubscription()) ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    }));
  await send('PUT', '/api/push/subscription', subscription.toJSON());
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

/** Sends a test notification to every subscribed device. */
export async function sendTestPush(): Promise<void> {
  await send('POST', '/api/push/test');
}
