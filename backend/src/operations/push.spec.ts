/** Unit tests for push.ts: device tokens, the Firebase settings, the message, and when a token is gone for good. */
import { assertionClaims, cleanPlatform, cleanToken, devicesToDrop, fcmConfig, MAX_BODY, MAX_DEVICES, MAX_TITLE, pushMessage, tokenGone } from './push';

const TOKEN = 'fcm-token:APA91bH_example-0123456789';

describe('push', () => {
  it('keeps a token as FCM issues it and refuses anything else', () => {
    expect(cleanToken(`  ${TOKEN} `)).toBe(TOKEN);
    expect(cleanToken('short')).toBeNull();
    expect(cleanToken('has a space in it, which no token has')).toBeNull();
    expect(cleanToken(42)).toBeNull();
    expect(cleanToken('x'.repeat(4097))).toBeNull();
    expect(cleanPlatform('ios')).toBe('ios');
    expect(cleanPlatform('desktop')).toBe('android');
  });

  it('is off until all three Firebase settings are given, and puts back the key’s line breaks', () => {
    expect(fcmConfig({})).toBeNull();
    expect(fcmConfig({ FCM_PROJECT_ID: 'p', FCM_CLIENT_EMAIL: 'svc@p.iam.gserviceaccount.com' })).toBeNull();
    expect(fcmConfig({ FCM_PROJECT_ID: 'p', FCM_CLIENT_EMAIL: 'svc@p', FCM_PRIVATE_KEY: 'not a key' })).toBeNull();
    const config = fcmConfig({
      FCM_PROJECT_ID: ' pilot-app ',
      FCM_CLIENT_EMAIL: 'svc@pilot-app.iam.gserviceaccount.com',
      FCM_PRIVATE_KEY: '-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n',
    });
    expect(config).toEqual({
      projectId: 'pilot-app',
      clientEmail: 'svc@pilot-app.iam.gserviceaccount.com',
      privateKey: '-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----',
    });
    expect(assertionClaims(config!, 1000)).toEqual({
      iss: 'svc@pilot-app.iam.gserviceaccount.com',
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: 1000,
      exp: 4600,
    });
  });

  it('builds one message per device, clipped for a lock screen, with where tapping leads', () => {
    const message = pushMessage(TOKEN, { id: 'n1', title: 'T'.repeat(150), body: 'B'.repeat(300), link: '/requests' }).message;
    expect(message.token).toBe(TOKEN);
    expect(message.notification.title).toHaveLength(MAX_TITLE);
    expect(message.notification.body).toHaveLength(MAX_BODY);
    expect(message.data).toEqual({ notificationId: 'n1', link: '/requests' });
    expect(pushMessage(TOKEN, { id: 'n2', title: 'Hi', body: '' }).message).toMatchObject({
      notification: { title: 'Hi' },
      data: { link: '/notifications' },
    });
    expect(pushMessage(TOKEN, { id: 'n2', title: 'Hi', body: '' }).message.notification).not.toHaveProperty('body');
  });

  it('drops a token FCM says is gone, and keeps it through passing trouble', () => {
    expect(tokenGone(404, {})).toBe(true);
    expect(tokenGone(400, { error: { details: [{ errorCode: 'UNREGISTERED' }] } })).toBe(true);
    expect(tokenGone(403, { error: { details: [{ errorCode: 'SENDER_ID_MISMATCH' }] } })).toBe(true);
    expect(tokenGone(400, { error: { message: 'Invalid JSON payload' } })).toBe(false);
    expect(tokenGone(500, 'UNREGISTERED')).toBe(false);
    expect(tokenGone(429, {})).toBe(false);
  });

  it('keeps the devices seen most recently when there are too many', () => {
    const devices = Array.from({ length: MAX_DEVICES + 2 }, (_, i) => ({ id: `d${i}`, lastSeenAt: new Date(2026, 0, i + 1) }));
    expect(devicesToDrop(devices).map((device) => device.id)).toEqual(['d1', 'd0']);
    expect(devicesToDrop(devices.slice(0, 3))).toEqual([]);
  });
});
