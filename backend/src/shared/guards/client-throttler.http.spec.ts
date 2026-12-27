/** Request limits over HTTP: who a request is counted against, through the real controller, guard and error filter. */
import { Controller, Get, INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import * as request from 'supertest';
import { configureRequestHandling } from '../../app-config';
import { AuthController } from '../../auth/auth.controller';
import { AuthService } from '../../auth/auth.service';
import { apiError, ErrorCode } from '../errors/api-error';
import { MetricsService } from '../metrics/metrics.service';
import { ClientThrottlerGuard, SIGN_INS_PER_ADDRESS, throttlersFor } from './client-throttler.guard';

@Controller('things')
class ThingsController {
  @Get()
  read() {
    return ['a thing'];
  }
}

const LIMIT = 3;

describe('request limits', () => {
  let app: INestApplication;
  let jwt: JwtService;

  // A fresh application per test: the counters live in the app.
  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        JwtModule.register({ secret: 'test-secret' }),
        ThrottlerModule.forRoot({ throttlers: throttlersFor({ ttl: 60_000, limit: LIMIT }) }),
      ],
      controllers: [AuthController, ThingsController],
      providers: [
        { provide: APP_GUARD, useClass: ClientThrottlerGuard },
        {
          provide: AuthService,
          useValue: {
            login: async ({ email, password }: { email: string; password: string }) => {
              if (password !== 'Password123') throw apiError(ErrorCode.AuthInvalidCredentials);
              return { access_token: `token of ${email}`, refresh_token: 'r', user: { email } };
            },
          },
        },
        { provide: ConfigService, useValue: { get: () => undefined } },
        MetricsService,
      ],
    }).compile();
    jwt = moduleRef.get(JwtService);
    app = configureRequestHandling(moduleRef.createNestApplication({ logger: false }), moduleRef.get(MetricsService));
    await app.init();
  });

  afterEach(() => app.close());

  // As it arrives in production: the caller's own address first, then what each hop added (Cloudflare, Docker).
  const from = (address: string) => `${address}, 172.18.0.1`;
  const signIn = (email: string, password = 'Password123', address = '203.0.113.7') =>
    request(app.getHttpServer()).post('/api/auth/login').set('X-Forwarded-For', from(address)).send({ email, password });
  const read = (token?: string, address = '203.0.113.7') => {
    const call = request(app.getHttpServer()).get('/api/things').set('X-Forwarded-For', from(address));
    return token ? call.set('Authorization', `Bearer ${token}`) : call;
  };
  const statuses = async (calls: (() => Promise<request.Response>)[]) => {
    const seen: number[] = [];
    for (const call of calls) seen.push((await call()).status);
    return seen;
  };
  const times = <T>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, index) => make(index));

  it('lets a whole office sign in at eight in the morning', async () => {
    // Ten a minute was meant for one client. One office is one address, so the eleventh colleague was refused.
    const seen = await statuses(times(30, (index) => async () => signIn(`person${index}@example.com`)));

    expect(seen).toEqual(times(30, () => 200));
  });

  it('stops the eleventh guess at one account, however its address is written, and says why', async () => {
    const guesses = times(10, (index) => async () => signIn(index % 2 ? 'Boss@Example.com' : 'boss@example.com', 'NotThePassword1'));
    expect(await statuses(guesses)).toEqual(times(10, () => 401));

    const refused = await signIn('boss@example.com', 'NotThePassword1');
    expect(refused.status).toBe(429);
    expect(refused.body.errorCode).toBe('TOO_MANY_REQUESTS');
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('stops one address trying account after account', async () => {
    const seen = await statuses(times(SIGN_INS_PER_ADDRESS + 1, (index) => async () => signIn(`p${index}@example.com`, 'NotThePassword1')));

    expect(seen.slice(0, -1).every((status) => status === 401)).toBe(true);
    expect(seen[seen.length - 1]).toBe(429);
    expect((await signIn('p0@example.com', 'NotThePassword1', '198.51.100.4')).status).toBe(401);
    // Dozens of requests one after another: more than the usual five seconds on a busy machine.
  }, 30_000);

  it('counts a signed-in person’s requests as theirs, not their office’s', async () => {
    const [bat, dorj] = ['u-bat', 'u-dorj'].map((sub) => jwt.sign({ sub }));

    expect(await statuses(times(LIMIT + 1, () => async () => read(bat)))).toEqual([200, 200, 200, 429]);
    expect((await read(dorj)).status).toBe(200);
    // The same person on another network is still the same person.
    expect((await read(bat, '198.51.100.4')).status).toBe(429);
  });

  it('does not take a token nobody signed for a person', async () => {
    // Otherwise a new made-up token each time would be a new caller each time.
    const forged = times(LIMIT + 1, (index) => new JwtService({ secret: 'guess' }).sign({ sub: `someone-${index}` }));

    expect(await statuses(forged.map((token) => async () => read(token)))).toEqual([200, 200, 200, 429]);
  });

  it('tells callers apart by the address the outermost proxy saw, not one they wrote themselves', async () => {
    expect(await statuses(times(LIMIT + 1, () => async () => read()))).toEqual([200, 200, 200, 429]);
    expect((await read(undefined, '198.51.100.4')).status).toBe(200);

    const invented = await request(app.getHttpServer()).get('/api/things').set('X-Forwarded-For', from('192.0.2.99, 203.0.113.7'));
    expect(invented.status).toBe(429);
  });
});
