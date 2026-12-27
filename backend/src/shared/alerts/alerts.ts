/**
 * Telling whoever runs the server that something broke (STATUS P1-13), as pure rules; AlertService sends.
 *
 * During the pilot nobody watches the logs. A server that answers 500 to every save, or that died in the night, was
 * found out when somebody on the floor complained. So the server says so itself - on a chat webhook and/or by
 * e-mail - and a watcher outside it (monitoring/watchdog.sh) says when it stops answering at all.
 *
 * Two rules keep an alert worth reading:
 *   - The same trouble is said once per 15 minutes, with how many times it happened meanwhile: a broken page
 *     opened by forty people is one message, not forty.
 *   - An alert carries no personal data: the route (ids replaced by ":id", no query string), the status, the
 *     error's class and the request id to find the full story in the logs. Never a body, a user or a message
 *     text, which can hold whatever a database error quoted.
 */

import { safePath } from '../logging/log-safe';

/** How often the same trouble is said again. */
export const ALERT_INTERVAL_MS = 15 * 60 * 1000;

/**
 * Remembers when each kind of trouble was last said. `take` answers whether to say it now, and how many times it
 * happened unsaid since the last message (null: stay quiet, it is counted for the next one).
 */
export class AlertThrottle {
  private readonly seen = new Map<string, { at: number; suppressed: number }>();

  constructor(private readonly intervalMs = ALERT_INTERVAL_MS) {}

  take(key: string, now: number): number | null {
    const last = this.seen.get(key);
    if (last && now - last.at < this.intervalMs) {
      last.suppressed += 1;
      return null;
    }
    this.seen.set(key, { at: now, suppressed: 0 });
    return last?.suppressed ?? 0;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The route a request hit, without its query and with ids as ":id", so one broken page is one kind of trouble. */
export const routeOf = (url: string) =>
  safePath(url.split('?')[0] || '/')
    .split('/')
    .map((part) => (UUID.test(part) || /^\d+$/.test(part) ? ':id' : part))
    .join('/');

/**
 * What a chat webhook is sent: Slack, Mattermost and Telegram's sendMessage read `text`; Discord reads `content`.
 * One body serves all four.
 */
export const webhookBody = (text: string) => ({ text, content: text });

export interface Alert {
  /** What counts as the same trouble, for the throttle. */
  key: string;
  subject: string;
  body: string;
}

const tail = (suppressed: number) => (suppressed > 0 ? `\n(${suppressed} more since the last alert)` : '');

/** A request the server failed (5xx). */
export const serverErrorAlert = (input: {
  server: string;
  status: number;
  method: string;
  url: string;
  error: string;
  requestId?: string;
}): Alert => {
  const route = routeOf(input.url);
  return {
    key: `5xx ${input.method} ${route}`,
    subject: `[${input.server}] ${input.status} on ${input.method} ${route}`,
    body: [
      `The server answered ${input.status} to ${input.method} ${route}.`,
      `Error: ${input.error}`,
      input.requestId ? `Request id: ${input.requestId} (search the backend log for it)` : 'No request id.',
    ].join('\n'),
  };
};

/** The process itself failed: an exception or a rejected promise nobody caught. */
export const crashAlert = (input: { server: string; kind: 'uncaughtException' | 'unhandledRejection'; error: string }): Alert => ({
  key: `crash ${input.kind}`,
  subject: `[${input.server}] ${input.kind === 'uncaughtException' ? 'backend crashed' : 'unhandled error in the backend'}`,
  body:
    input.kind === 'uncaughtException'
      ? `The backend stopped on an uncaught ${input.error}. Docker starts it again; the log has the stack.`
      : `A promise was rejected with ${input.error} and nothing handled it. The backend keeps running; the log has the stack.`,
});

/** Started, or started again: after a crash this is how somebody learns it came back. */
export const startedAlert = (input: { server: string; version: string }): Alert => ({
  key: 'started',
  subject: `[${input.server}] backend started`,
  body: `The backend (version ${input.version}) started and is answering.`,
});

/** The message text with how many times it happened unsaid. */
export const alertText = (alert: Alert, suppressed: number) => `${alert.subject}\n${alert.body}${tail(suppressed)}`;

/** The class of what was thrown, never its message: messages quote data. */
export const errorName = (error: unknown) =>
  error instanceof Error ? error.name || error.constructor?.name || 'Error' : typeof error;
