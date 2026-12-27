/** Unit test for logging.interceptor.ts: a call is traceable, and nothing anybody wrote is in the log. */
import { Logger } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';
import { LoggingInterceptor } from './logging.interceptor';

const contextFor = (request: object, response: object) =>
  ({ switchToHttp: () => ({ getRequest: () => request, getResponse: () => response }) }) as never;

describe('LoggingInterceptor', () => {
  const lines: string[] = [];

  beforeEach(() => {
    lines.length = 0;
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((line: unknown) => void lines.push(`${level} ${String(line)}`));
    }
  });

  afterEach(() => jest.restoreAllMocks());

  const request = () => ({
    method: 'POST',
    url: '/api/leave?note=family',
    headers: {} as Record<string, string>,
    user: { id: 'user-1' },
    body: { note: 'My mother is in hospital', password: 'Password123' },
  });

  it('says who called what and which fields came, and none of the words', async () => {
    const asked = request();
    const setHeader = jest.fn();
    await lastValueFrom(new LoggingInterceptor().intercept(contextFor(asked, { statusCode: 201, setHeader }), { handle: () => of('ok') }));

    const log = lines.join('\n');
    expect(log).toContain('"userId":"user-1"');
    expect(log).toContain('"fields":["note","password"]');
    expect(log).toContain('"statusCode":201');
    expect(log).not.toMatch(/hospital|family|Password123/);
    // One id in the log, in the answer and for the error filter.
    const id = asked.headers['x-request-id'];
    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', id);
    expect(log).toContain(id);
  });

  it('logs a refusal as a warning and a failure of ours as an error', async () => {
    const run = (error: unknown) =>
      lastValueFrom(
        new LoggingInterceptor().intercept(contextFor(request(), {}), { handle: () => throwError(() => error) }),
      ).catch(() => undefined);

    await run({ status: 404 });
    expect(lines[1]).toMatch(/^warn .*"statusCode":404/);
    await run(new Error('the database said hospital'));
    expect(lines[3]).toMatch(/^error .*"statusCode":500/);
    expect(lines.join()).not.toContain('hospital');
  });
});
