/** /telemetry over HTTP, through the real controller, sign-in guard and validation. */
import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { configureRequestHandling } from '../../app-config';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { MetricsService } from '../metrics/metrics.service';
import { TelemetryController } from './telemetry.controller';
import { TelemetryService } from './telemetry.service';

describe('/telemetry', () => {
  let app: INestApplication;
  const telemetry = { error: jest.fn().mockResolvedValue(undefined), screen: jest.fn().mockResolvedValue(undefined) };
  const post = (path: string, body: object) => request(app.getHttpServer()).post(`/api/telemetry/${path}`).send(body);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [TelemetryController],
      providers: [{ provide: TelemetryService, useValue: telemetry }, MetricsService],
    })
      .overrideGuard(JwtAuthGuard)
      // Nobody is signed in: only what is public gets through.
      .useValue({
        canActivate: (context) => {
          if (new Reflector().get(IS_PUBLIC_KEY, context.getHandler())) return true;
          throw new UnauthorizedException();
        },
      })
      .compile();
    app = moduleRef.createNestApplication();
    configureRequestHandling(app, app.get(MetricsService));
    await app.init();
  });
  afterAll(() => app.close());

  it('takes an error from somebody not signed in, with the ids out of its screen', async () => {
    await post('errors', { platform: 'web', type: 'TypeError', screen: '/tasks/7' }).expect(202);
    expect(telemetry.error).toHaveBeenCalledWith({ platform: 'web', type: 'TypeError', where: '/tasks/:id' });
  });

  it('refuses a message, or a type that is one', async () => {
    telemetry.error.mockClear();
    await post('errors', { platform: 'web', type: 'TypeError', screen: '/', message: 'bat@example.mn' }).expect(400);
    await post('errors', { platform: 'web', type: 'no such user: Bat', screen: '/' }).expect(400);
    expect(telemetry.error).not.toHaveBeenCalled();
  });

  it('counts screens only of people signed in', async () => {
    await post('screens', { platform: 'web', screen: '/tasks', visit: '0b8f4d0e-3c0e-4c55-9d1e-6f0c5a2f7a11' }).expect(401);
    expect(telemetry.screen).not.toHaveBeenCalled();
  });
});
