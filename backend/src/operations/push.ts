/**
 * Push to phones (PLAN_V2 §2 "push мэдэгдэл"): every in-app notification can also reach the person's phone through
 * Firebase Cloud Messaging (FCM, HTTP v1). It is off until the organisation running the server gives it a Firebase
 * service account (FCM_PROJECT_ID, FCM_CLIENT_EMAIL, FCM_PRIVATE_KEY); without one nothing is sent and nothing fails.
 *
 *   phone signs in ─► POST /me/push-devices {token}       one row per device token (push_devices)
 *   notify() saves a notification ─► PushService.send ─► each of the person's devices
 *   FCM says the token is gone (404 / UNREGISTERED) ─► the row is removed
 *   phone signs out ─► POST /me/push-devices/forget {token}
 *
 * The inbox stays the record: a push that fails is only a missed nudge. Pure functions; PushService does the I/O;
 * push.spec.ts states the rules.
 */

export const PLATFORMS = ['android', 'ios', 'web'] as const;
export type Platform = (typeof PLATFORMS)[number];

/** The most devices one person keeps; a new one past this replaces the one seen longest ago. */
export const MAX_DEVICES = 10;
/** FCM's limits are larger; these keep a notice readable on a lock screen. */
export const MAX_TITLE = 100;
export const MAX_BODY = 240;

/** A device token as FCM issues it: printable, no spaces, of a sane length; anything else is null. */
export const cleanToken = (input: unknown): string | null => {
  if (typeof input !== 'string') return null;
  const token = input.trim();
  return token.length >= 20 && token.length <= 4096 && /^[\x21-\x7e]+$/.test(token) ? token : null;
};

export const cleanPlatform = (input: unknown): Platform => (PLATFORMS.includes(input as Platform) ? (input as Platform) : 'android');

export interface FcmConfig {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

/**
 * The service account from the environment, or null when any part is missing - push is then off. A private key
 * pasted into an environment variable usually has its line breaks written as "\n"; they are put back.
 */
export const fcmConfig = (env: Record<string, string | undefined>): FcmConfig | null => {
  const projectId = env.FCM_PROJECT_ID?.trim();
  const clientEmail = env.FCM_CLIENT_EMAIL?.trim();
  const privateKey = env.FCM_PRIVATE_KEY?.replace(/\\n/g, '\n').trim();
  if (!projectId || !clientEmail || !privateKey?.includes('PRIVATE KEY')) return null;
  return { projectId, clientEmail, privateKey };
};

/** The claims of the signed assertion exchanged for an access token (Google's OAuth 2.0 for service accounts). */
export const assertionClaims = (config: FcmConfig, nowSeconds: number) => ({
  iss: config.clientEmail,
  scope: 'https://www.googleapis.com/auth/firebase.messaging',
  aud: 'https://oauth2.googleapis.com/token',
  iat: nowSeconds,
  exp: nowSeconds + 3600,
});

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

/**
 * One FCM v1 message for one device: the notice as the phone shows it, and in `data` where tapping it leads (the
 * app opens its inbox, or the screen the link names). Data values must be strings for FCM.
 */
export const pushMessage = (token: string, notice: { id: string; title: string; body?: string | null; link?: string | null }) => ({
  message: {
    token,
    notification: { title: clip(notice.title, MAX_TITLE), ...(notice.body ? { body: clip(notice.body, MAX_BODY) } : {}) },
    data: { notificationId: notice.id, link: notice.link ?? '/notifications' },
    // High so a closed phone shows it at once; the app declares no channel of its own, so Android uses FCM's default.
    android: { priority: 'high' as const },
  },
});

/**
 * Whether FCM's answer means the token will never work again, so the device row should go: 404 (not found) or an
 * error naming the token unregistered or invalid. A 5xx or a 429 is passing trouble and keeps the row.
 */
export const tokenGone = (status: number, body: unknown): boolean => {
  if (status === 404) return true;
  if (status !== 400 && status !== 403) return false;
  const text = typeof body === 'string' ? body : JSON.stringify(body ?? '');
  return /UNREGISTERED|registration-token-not-registered|invalid-registration-token|SENDER_ID_MISMATCH/i.test(text);
};

/** Which devices to drop when a person registers one more than MAX_DEVICES: those seen longest ago. */
export const devicesToDrop = <T extends { lastSeenAt: Date | string }>(devices: T[]): T[] =>
  [...devices]
    .sort((a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime())
    .slice(MAX_DEVICES);
