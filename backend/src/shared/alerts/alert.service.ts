/**
 * Sends the alerts that alerts.ts words: to ALERT_WEBHOOK_URL (a chat webhook: Telegram, Slack, Discord,
 * Mattermost) and/or ALERT_EMAIL (through the application's mailer, so only when SMTP is set up). With neither set
 * it only logs. Sending never throws and never waits on the caller's request: an alert that cannot be sent is a
 * log line, not a second failure.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MAILER, Mailer } from '../mail/mailer';
import { Alert, alertText, AlertThrottle, crashAlert, errorName, serverErrorAlert, startedAlert, webhookBody } from './alerts';

/** How long a webhook may take before the alert is given up. */
const WEBHOOK_TIMEOUT_MS = 5000;

type Post = (url: string, body: unknown) => Promise<void>;

const postJson: Post = async (url, body) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`webhook answered ${response.status}`);
};

@Injectable()
export class AlertService {
  private readonly logger = new Logger('Alerts');
  private readonly throttle = new AlertThrottle();
  private readonly webhook: string;
  private readonly email: string;
  /** Which server is talking, so two deployments' alerts in one chat are told apart. */
  readonly server: string;
  /** Replaced in tests. */
  post: Post = postJson;

  constructor(
    config: ConfigService,
    @Inject(MAILER) private readonly mailer: Mailer,
  ) {
    this.webhook = config.get<string>('ALERT_WEBHOOK_URL') ?? '';
    this.email = config.get<string>('ALERT_EMAIL') ?? '';
    const base = config.get<string>('APP_BASE_URL') ?? '';
    this.server = base ? base.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : 'productivity-platform';
  }

  /** Whether any channel is set up; with none, alerts are only logged. */
  get enabled() {
    return Boolean(this.webhook || this.email);
  }

  /** Says one alert, unless the same trouble was said in the last 15 minutes (then it is counted). */
  async send(alert: Alert, now = Date.now()): Promise<void> {
    const suppressed = this.throttle.take(alert.key, now);
    if (suppressed === null) return;
    const text = alertText(alert, suppressed);
    this.logger.warn(text.replace(/\n/g, ' | '));
    if (!this.enabled) return;
    const sends: Array<Promise<void>> = [];
    if (this.webhook) sends.push(this.post(this.webhook, webhookBody(text)));
    if (this.email) sends.push(this.mailer.send({ to: this.email, subject: alert.subject, body: text }));
    const results = await Promise.allSettled(sends);
    for (const result of results) {
      if (result.status === 'rejected') this.logger.error(`Alert not delivered: ${errorName(result.reason)}`);
    }
  }

  /** A request answered 5xx (HttpExceptionFilter). Not awaited by the request. */
  serverError(input: { status: number; method: string; url: string; error: unknown; requestId?: string }) {
    void this.send(serverErrorAlert({ ...input, server: this.server, error: errorName(input.error) }));
  }

  crash(kind: 'uncaughtException' | 'unhandledRejection', error: unknown) {
    return this.send(crashAlert({ server: this.server, kind, error: errorName(error) }));
  }

  started(version: string) {
    return this.send(startedAlert({ server: this.server, version }));
  }
}
