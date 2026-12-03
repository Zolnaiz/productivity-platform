/** Unit tests for alerts.ts and alert.service.ts: what an alert says, how often, and where it goes. */
import { AlertService } from './alert.service';
import { ALERT_INTERVAL_MS, AlertThrottle, alertText, errorName, routeOf, serverErrorAlert, webhookBody } from './alerts';

const config = (values: Record<string, string>) => ({ get: (key: string) => values[key] }) as never;

describe('alerts', () => {
  it('says the same trouble once per interval and counts what it kept quiet', () => {
    const throttle = new AlertThrottle();
    expect(throttle.take('a', 0)).toBe(0);
    expect(throttle.take('a', 1000)).toBeNull();
    expect(throttle.take('a', 2000)).toBeNull();
    expect(throttle.take('b', 2000)).toBe(0);
    expect(throttle.take('a', ALERT_INTERVAL_MS + 1)).toBe(2);
    expect(throttle.take('a', ALERT_INTERVAL_MS + 2)).toBeNull();
  });

  it('groups a route by its shape and drops the query', () => {
    expect(routeOf('/api/tasks/0f8e2b1c-3d4a-4b5c-9d6e-7f8091a2b3c4/checklist?x=secret')).toBe('/api/tasks/:id/checklist');
    expect(routeOf('/api/notifications/42/read')).toBe('/api/notifications/:id/read');
    expect(routeOf('?only=query')).toBe('/');
  });

  it('carries the route, status, error class and request id, and no message text', () => {
    const alert = serverErrorAlert({
      server: 'pp.example',
      status: 500,
      method: 'PATCH',
      url: '/api/tasks/0f8e2b1c-3d4a-4b5c-9d6e-7f8091a2b3c4?token=abc',
      error: errorName(new TypeError('duplicate key (email)=(someone@example.com)')),
      requestId: 'req-1',
    });
    expect(alert.key).toBe('5xx PATCH /api/tasks/:id');
    expect(alert.subject).toBe('[pp.example] 500 on PATCH /api/tasks/:id');
    const text = alertText(alert, 3);
    expect(text).toContain('Error: TypeError');
    expect(text).toContain('Request id: req-1');
    expect(text).toContain('(3 more since the last alert)');
    expect(text).not.toContain('someone@example.com');
    expect(text).not.toContain('token');
    expect(webhookBody('hi')).toEqual({ text: 'hi', content: 'hi' });
  });

  it('sends to the webhook and the e-mail address, once per interval, and survives a channel that fails', async () => {
    const mailer = { send: jest.fn().mockRejectedValue(new Error('smtp down')), describe: () => '' };
    const alerts = new AlertService(
      config({ ALERT_WEBHOOK_URL: 'https://hooks.example/abc', ALERT_EMAIL: 'ops@example.com', APP_BASE_URL: 'https://pp.example/app' }),
      mailer,
    );
    alerts.post = jest.fn().mockResolvedValue(undefined);
    const alert = { key: 'k', subject: 's', body: 'b' };

    await alerts.send(alert, 0);
    await alerts.send(alert, 1000);
    expect(alerts.post).toHaveBeenCalledTimes(1);
    expect(alerts.post).toHaveBeenCalledWith('https://hooks.example/abc', { text: 's\nb', content: 's\nb' });
    expect(mailer.send).toHaveBeenCalledWith({ to: 'ops@example.com', subject: 's', body: 's\nb' });
    expect(alerts.server).toBe('pp.example');
  });

  it('only logs when no channel is set up', async () => {
    const mailer = { send: jest.fn(), describe: () => '' };
    const alerts = new AlertService(config({}), mailer);
    alerts.post = jest.fn();
    expect(alerts.enabled).toBe(false);
    await alerts.started('1.0.0');
    expect(alerts.post).not.toHaveBeenCalled();
    expect(mailer.send).not.toHaveBeenCalled();
  });
});
