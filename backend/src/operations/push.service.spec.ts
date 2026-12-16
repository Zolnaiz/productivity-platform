/**
 * Unit tests for push.service.ts with an in-memory device table and a fake FCM: off without settings, registering
 * and forgetting devices, sending to each device, dropping a gone token, and reusing the access token.
 */
import { generateKeyPairSync } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PushDevice } from './entities/push-device.entity';
import { MAX_DEVICES } from './push';
import { PushService } from './push.service';

const TOKEN = (n: number) => `fcm-token-${n}-0123456789abcdef`;

/** Just enough of a TypeORM repository for the service: rows kept in an array. */
const memoryDevices = () => {
  let rows: PushDevice[] = [];
  let next = 1;
  const matches = (row: PushDevice, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => {
      const wanted = value as { _type?: string; _value?: unknown[] };
      return wanted?._type === 'in' ? wanted._value!.includes((row as never)[key]) : (row as never)[key] === value;
    });
  return {
    rows: () => rows,
    repo: {
      findOne: async ({ where }: { where: Record<string, unknown> }) => rows.find((row) => matches(row, where)) ?? null,
      find: async ({ where }: { where: Record<string, unknown> }) => rows.filter((row) => matches(row, where)),
      create: (data: Partial<PushDevice>) => ({ ...data }) as PushDevice,
      save: async (row: PushDevice) => {
        if (!row.id) {
          row.id = `d${next++}`;
          rows.push(row);
        }
        return row;
      },
      delete: async (where: Record<string, unknown>) => {
        const before = rows.length;
        rows = rows.filter((row) => !matches(row, where));
        return { affected: before - rows.length };
      },
    },
  };
};

const configured = () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const values: Record<string, string> = {
    FCM_PROJECT_ID: 'pilot-app',
    FCM_CLIENT_EMAIL: 'svc@pilot-app.iam.gserviceaccount.com',
    FCM_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  };
  return { get: (key: string) => values[key] } as unknown as ConfigService;
};
const unconfigured = { get: () => undefined } as unknown as ConfigService;
const me = { id: 'u1', organizationId: 'o1' };

const reply = (status: number, body: unknown) =>
  ({ ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) }) as Response;

// The slow part is generating an RSA key (configured()); a busy parallel run once took longer than jest's 5 s default.
jest.setTimeout(30000);

describe('PushService', () => {
  afterEach(() => jest.useRealTimers());

  it('is off without Firebase settings: devices are still kept, nothing is sent', async () => {
    const table = memoryDevices();
    const service = new PushService(table.repo as never, unconfigured);
    service.http = jest.fn();
    expect(service.enabled).toBe(false);
    expect(await service.register({ token: TOKEN(1), platform: 'android' }, me)).toEqual({ registered: true, enabled: false });
    expect(await service.send('u1', { id: 'n1', title: 'Hello' })).toEqual({ sent: 0 });
    expect(service.http).not.toHaveBeenCalled();
  });

  it('moves a known token to whoever signs in on that phone, keeps at most ten, and forgets only one’s own', async () => {
    // register() stamps lastSeenAt with the wall clock. On the real clock, which devices count as "seen longest ago"
    // hung on how many milliseconds a busy run happened to tick between calls (ties drop the wrong ones), so the
    // clock is held and moved a second before each registration, as on real phones.
    jest.useFakeTimers({ now: new Date('2026-12-01T09:00:00Z') });
    const table = memoryDevices();
    const service = new PushService(table.repo as never, unconfigured);
    const register = (token: string, user: { id: string; organizationId: string }) => {
      jest.setSystemTime(Date.now() + 1000);
      return service.register({ token }, user);
    };
    await register(TOKEN(1), { id: 'someone-else', organizationId: 'o1' });
    await register(TOKEN(1), me);
    expect(table.rows()).toHaveLength(1);
    expect(table.rows()[0].userId).toBe('u1');
    for (let i = 2; i <= MAX_DEVICES + 2; i += 1) await register(TOKEN(i), me);
    expect(table.rows().filter((row) => row.userId === 'u1')).toHaveLength(MAX_DEVICES);
    // The two seen longest ago are the ones dropped: TOKEN(1) and TOKEN(2).
    expect(table.rows().map((row) => row.token)).toEqual(Array.from({ length: MAX_DEVICES }, (_, i) => TOKEN(i + 3)));
    await expect(service.register({ token: 'bad' }, me)).rejects.toBeTruthy();
    expect(await service.forget({ token: TOKEN(5) }, { id: 'intruder' })).toEqual({ forgotten: false });
    expect(await service.forget({ token: TOKEN(5) }, me)).toEqual({ forgotten: true });
  });

  it('sends to each device with one access token, and drops a token FCM says is gone', async () => {
    const table = memoryDevices();
    const service = new PushService(table.repo as never, configured());
    await service.register({ token: TOKEN(1) }, me);
    await service.register({ token: TOKEN(2) }, me);
    const calls: Array<{ url: string; body: string }> = [];
    service.http = jest.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      if (url.includes('oauth2')) return reply(200, { access_token: 'access-1', expires_in: 3600 });
      return JSON.parse(String(init.body)).message.token === TOKEN(2) ? reply(404, { error: { status: 'NOT_FOUND' } }) : reply(200, {});
    }) as never;

    expect(await service.send('u1', { id: 'n1', title: 'A request to decide', link: '/requests' })).toEqual({ sent: 1 });
    expect(calls[0].url).toBe('https://oauth2.googleapis.com/token');
    expect(calls[0].body).toContain('grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer');
    expect(calls.filter((call) => call.url.endsWith('/v1/projects/pilot-app/messages:send'))).toHaveLength(2);
    expect(table.rows().map((row) => row.token)).toEqual([TOKEN(1)]);

    await service.send('u1', { id: 'n2', title: 'Again' });
    // The access token is reused: one exchange for both sends.
    expect(calls.filter((call) => call.url.includes('oauth2'))).toHaveLength(1);
  });

  it('never throws when FCM cannot be reached', async () => {
    const table = memoryDevices();
    const service = new PushService(table.repo as never, configured());
    await service.register({ token: TOKEN(1) }, me);
    service.http = jest.fn(async () => {
      throw new Error('offline');
    }) as never;
    expect(await service.send('u1', { id: 'n1', title: 'Hello' })).toEqual({ sent: 0 });
    expect(table.rows()).toHaveLength(1);
  });
});
