/** Unit tests for error and usage reporting: what leaves the server, and that nothing does without a key. */
import { createServer } from 'http';
import { AddressInfo } from 'net';
import { ConfigService } from '@nestjs/config';
import { AlertService } from '../alerts/alert.service';
import { envValidationSchema } from '../config/env.validation';
import { framesOf, postHogEvent, screenOf, sentryEnvelope, sentryTarget } from './telemetry';
import { TelemetryService } from './telemetry.service';

const DSN = 'https://abc123@o1.ingest.de.sentry.io/42';
const service = (values: Record<string, string>) => {
  const telemetry = new TelemetryService({ get: (key: string) => values[key] } as unknown as ConfigService);
  const post = jest.fn().mockResolvedValue(undefined);
  telemetry.post = post;
  return { telemetry, post };
};
const view = { platform: 'web' as const, screen: '/tasks', visit: '0b8f4d0e-3c0e-4c55-9d1e-6f0c5a2f7a11' };

describe('what is said', () => {
  it('names a screen without the ids, tokens and searches in its address', () => {
    expect(screenOf('/projects/3f2b0c1e-1111-4222-8333-444455556666/plan?q=Bat#x')).toBe('/projects/:id/plan');
    expect(screenOf('/reset-password/abcdefghij')).toBe('/reset-password/:id');
    expect(screenOf('/users/Бат')).toBe('/users/:id');
    expect(screenOf('')).toBe('/');
  });

  it('reads the frames of Node, Chrome, Firefox and Dart stacks, oldest first, and drops the message', () => {
    const node = framesOf(
      'QueryFailedError: duplicate key (email)=(bat@example.mn)\n    at Object.save (/app/dist/users/users.service.js:10:5)\n    at async /app/node_modules/x/y.js:3:1\n    at node:internal/process:1:2',
    );
    expect(node.map((frame) => [frame.function, frame.filename, frame.lineno, frame.in_app])).toEqual([
      ['?', 'node:internal/process', 1, false],
      ['?', 'node_modules/x/y.js', 3, false],
      ['Object.save', 'dist/users/users.service.js', 10, true],
    ]);
    expect(framesOf('TypeError: x\n    at Kr (https://pp.example/assets/TasksPage-a1.js:2:345)')[0]).toMatchObject({
      function: 'Kr',
      filename: 'assets/TasksPage-a1.js',
      lineno: 2,
      colno: 345,
    });
    expect(framesOf('load@https://pp.example/assets/a.js:1:9')[0]).toMatchObject({ function: 'load', filename: 'assets/a.js' });
    const dart = framesOf(
      '#0      _TodayState.build (package:productivity_mobile/screens/today_screen.dart:88:12)\n#1      StatefulElement.build (package:flutter/src/widgets/framework.dart:5000:27)',
    );
    expect(dart.map((frame) => [frame.filename, frame.in_app])).toEqual([
      ['package:flutter/src/widgets/framework.dart', false],
      ['package:productivity_mobile/screens/today_screen.dart', true],
    ]);
  });

  it('addresses a DSN’s project and writes an envelope of three JSON lines', () => {
    expect(sentryTarget(DSN)).toEqual({ url: 'https://o1.ingest.de.sentry.io/api/42/envelope/', key: 'abc123' });
    expect(sentryTarget('https://sentry.io/42')).toBeNull();
    const [envelope, item, event] = sentryEnvelope(
      { platform: 'server', type: 'TypeError', where: '500 GET /api/tasks/:id', requestId: 'r-1', version: '1.0.0' },
      'pp.example',
    )
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(item).toEqual({ type: 'event' });
    expect(event.event_id).toMatch(/^[0-9a-f]{32}$/);
    expect(envelope.event_id).toBe(event.event_id);
    expect(event).toMatchObject({
      platform: 'node',
      release: 'server@1.0.0',
      tags: { app: 'server', request_id: 'r-1' },
      exception: { values: [{ type: 'TypeError', value: '500 GET /api/tasks/:id' }] },
    });
  });

  it('counts a screen without making a person of the visitor', () => {
    const event = postHogEvent({ ...view, screen: '/tasks/3f2b0c1e-1111-4222-8333-444455556666' }, 'phc_k', 'pp.example');
    expect(event).toMatchObject({ event: '$pageview', distinct_id: view.visit });
    expect(event.properties).toMatchObject({
      $current_url: 'https://pp.example/tasks/:id',
      $process_person_profile: false,
      $geoip_disable: true,
    });
    expect(postHogEvent({ ...view, platform: 'phone' }, 'phc_k', 'pp.example').event).toBe('$screen');
  });
});

describe('sending', () => {
  it('sends nothing without the keys', async () => {
    const { telemetry, post } = service({});
    expect(telemetry.wants).toEqual({ errors: false, usage: false });
    await telemetry.error({ platform: 'web', type: 'Error', where: '/' });
    await telemetry.screen(view);
    expect(post).not.toHaveBeenCalled();
  });

  it('sends each to its own service, and survives one that refuses', async () => {
    const { telemetry, post } = service({ SENTRY_DSN: DSN, POSTHOG_KEY: 'phc_k' });
    post.mockRejectedValue(new Error('answered 429'));
    await telemetry.error({ platform: 'web', type: 'Error', where: '/' });
    await telemetry.screen(view);
    expect(post.mock.calls.map(([url]) => url)).toEqual([
      'https://o1.ingest.de.sentry.io/api/42/envelope/',
      'https://eu.i.posthog.com/i/v0/e/',
    ]);
    expect(post.mock.calls[0][1]['X-Sentry-Auth']).toContain('sentry_key=abc123');
  });

  it('really posts, to a stand-in for Sentry', async () => {
    const received: Array<{ url?: string; auth?: unknown; lines: number }> = [];
    const stand = createServer((request, response) => {
      let body = '';
      request.on('data', (chunk) => (body += chunk));
      request.on('end', () => {
        received.push({ url: request.url, auth: request.headers['x-sentry-auth'], lines: body.split('\n').length });
        response.end('{}');
      });
    });
    await new Promise<void>((resolve) => stand.listen(0, '127.0.0.1', resolve));
    const { port } = stand.address() as AddressInfo;
    const telemetry = new TelemetryService({
      get: (key: string) => (key === 'SENTRY_DSN' ? `http://abc@127.0.0.1:${port}/7` : ''),
    } as unknown as ConfigService);
    await telemetry.error({ platform: 'phone', type: 'StateError', where: '/today' });
    await new Promise((resolve) => stand.close(resolve));
    expect(received).toEqual([{ url: '/api/7/envelope/', auth: expect.stringContaining('sentry_key=abc'), lines: 3 }]);
  });

  it('stops at 30 errors a minute and starts again the next', async () => {
    const { telemetry, post } = service({ SENTRY_DSN: DSN });
    const report = { platform: 'web' as const, type: 'Error', where: '/' };
    for (let n = 0; n < 40; n += 1) await telemetry.error(report, 100_000);
    expect(post).toHaveBeenCalledTimes(30);
    await telemetry.error(report, 160_000);
    expect(post).toHaveBeenCalledTimes(31);
  });

  it('hears of the server’s own failures from AlertService, without their message', async () => {
    const { telemetry, post } = service({ SENTRY_DSN: DSN });
    const alerts = new AlertService({ get: () => '' } as unknown as ConfigService, { send: jest.fn(), describe: () => '' }, telemetry);
    alerts.serverError({ status: 500, method: 'PATCH', url: '/api/users/7?q=Bat', error: new Error('(email)=(bat@example.mn)') });
    await alerts.crash('uncaughtException', new TypeError('bat@example.mn'));
    expect(post).toHaveBeenCalledTimes(2);
    const sent = post.mock.calls.map(([, , body]) => body).join('\n');
    expect(sent).toContain('500 PATCH /api/users/:id');
    expect(sent).not.toMatch(/bat/i);
  });

  it('refuses at start a key that cannot be right', () => {
    const problem = (value: Record<string, string>) =>
      envValidationSchema.validate(value, { abortEarly: false, allowUnknown: true }).error?.details.map((d) => d.path[0]) ?? [];
    expect(problem({ SENTRY_DSN: 'abc', POSTHOG_KEY: 'phx_personal' })).toEqual(expect.arrayContaining(['SENTRY_DSN', 'POSTHOG_KEY']));
    expect(problem({ SENTRY_DSN: DSN, POSTHOG_KEY: 'phc_k' })).not.toEqual(expect.arrayContaining(['SENTRY_DSN']));
  });
});
