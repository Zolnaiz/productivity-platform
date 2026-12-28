/** The address of an account: confirmed from the mail, changed only with the password, and never a way into the account. */
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MAILER, OutgoingMail } from '../../src/shared/mail/mailer';
import { AuthService } from '../../src/auth/auth.service';
import { bootApp, Client, clientFor, data, errorCode } from './app';

const PASSWORD = 'Password123';
let app: INestApplication;
let sent: OutgoingMail[];
let owner: Client;
let email: string;

const linkIn = (mail: OutgoingMail) => mail.body.match(/confirm-email\/(\S+)/)![1];
/** The mail leaves after the answer. */
const mailTo = async (address: string) => {
  for (let tries = 0; tries < 50; tries += 1) {
    const mail = sent.filter((each) => each.to === address && each.body.includes('/confirm-email/')).pop();
    if (mail) return mail;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('No confirmation was mailed');
};
const asked = async () => data(await owner.get('/auth/me')).needsEmailConfirmation;

beforeAll(async () => {
  app = await bootApp();
  // This server can send mail; the transport itself only records.
  const auth = app.get(AuthService, { strict: false }) as unknown as { configService: ConfigService; mailer: { send: unknown } };
  const settings: Record<string, string> = { MAIL_TRANSPORT: 'smtp', APP_BASE_URL: 'https://app.test' };
  const real = auth.configService;
  auth.configService = { get: (key: string, fallback?: string) => settings[key] ?? real.get<string>(key, fallback as string) } as unknown as ConfigService;
  jest.spyOn(app.get(MAILER, { strict: false }), 'send').mockImplementation(async (mail) => void sent.push(mail as OutgoingMail));
});

afterAll(async () => {
  await app?.close();
});

beforeEach(async () => {
  sent = [];
  const stamp = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
  email = `confirm.${stamp}@uc.test`;
  const answer = await clientFor(app).post('/auth/register', { firstName: 'Owner', lastName: 'Test', email, password: PASSWORD, organizationName: `Confirm ${stamp}` });
  expect(answer.status).toBe(201);
  owner = clientFor(app, data(answer).access_token);
});

describe('Confirming an address', () => {
  it('is asked of whoever registers, and settled by the link in the mail', async () => {
    expect(await asked()).toBe(true);
    const token = linkIn(await mailTo(email));

    expect((await clientFor(app).post('/auth/confirm-email', { token })).status).toBe(200);
    expect(await asked()).toBe(false);
    expect(data(await owner.post('/auth/confirm-email/resend'))).toEqual({ sent: false });
  });

  it('keeps the link and the session apart', async () => {
    const token = linkIn(await mailTo(email));
    expect((await clientFor(app, token).get('/auth/me')).status).toBe(401);
    expect(errorCode(await clientFor(app).post('/auth/confirm-email', { token: owner.token }))).toBe('EMAIL_CONFIRMATION_INVALID');
  });
});

describe('Changing an address', () => {
  it('needs the password, whichever way it is asked', async () => {
    const next = `next.${email}`;
    const { id } = data(await owner.get('/auth/me'));
    for (const answer of [
      await owner.post('/auth/change-email', { email: next, currentPassword: 'Wrong1234' }),
      await owner.patch('/users/profile/me', { email: next }),
      await owner.patch(`/users/${id}`, { email: next }),
    ]) {
      expect(answer.status).toBeGreaterThanOrEqual(400);
    }
    expect(data(await owner.get('/auth/me')).email).toBe(email);
  });

  it('asks for the new one, and the link sent to the old one no longer counts', async () => {
    const old = linkIn(await mailTo(email));
    const next = `next.${email}`;
    expect((await owner.post('/auth/change-email', { email: next, currentPassword: PASSWORD })).status).toBe(200);

    expect(errorCode(await clientFor(app).post('/auth/confirm-email', { token: old }))).toBe('EMAIL_CONFIRMATION_INVALID');
    expect(await asked()).toBe(true);
    expect((await clientFor(app).post('/auth/confirm-email', { token: linkIn(await mailTo(next)) })).status).toBe(200);
    expect(await asked()).toBe(false);
    expect((await clientFor(app).post('/auth/login', { email: next, password: PASSWORD })).status).toBe(200);
  });
});

describe('Guessing the password from a device left signed in', () => {
  it('is stopped after ten tries a minute', async () => {
    const statuses: number[] = [];
    for (let tries = 0; tries < 11; tries += 1) {
      statuses.push((await owner.post('/auth/change-password', { currentPassword: `Guess${tries}xx`, newPassword: 'Another1234' })).status);
    }
    expect(statuses).toEqual([...Array(10).fill(400), 429]);
  });
});
