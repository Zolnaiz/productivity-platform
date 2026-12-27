/**
 * Sends what telemetry.ts words: errors to Sentry (SENTRY_DSN) and screens opened to PostHog (POSTHOG_KEY). Each is
 * off while its setting is empty, and then nothing leaves this server. Used by AlertService for the server's own
 * failures and by TelemetryController for the apps'. Sending never throws: a report that cannot be delivered is a
 * log line, not a second failure.
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ErrorReport, postHogEvent, ScreenView, sentryEnvelope, sentryTarget, SentryTarget } from './telemetry';

const TIMEOUT_MS = 5000;

/** Errors sent per minute at most: a broken page opened by everybody must not use up the month's allowance. */
const ERRORS_PER_MINUTE = 30;

type Post = (url: string, headers: Record<string, string>, body: string) => Promise<void>;

const postOut: Post = async (url, headers, body) => {
  const response = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw new Error(`answered ${response.status}`);
};

@Injectable()
export class TelemetryService {
  private readonly logger = new Logger('Telemetry');
  private readonly sentry: SentryTarget | null;
  private readonly postHogKey: string;
  private readonly postHogHost: string;
  /** Which deployment is talking, as AlertService names it. */
  private readonly server: string;
  private minute = { startedAt: 0, sent: 0 };
  /** Replaced in tests. */
  post: Post = postOut;

  constructor(config: ConfigService) {
    this.sentry = sentryTarget(config.get<string>('SENTRY_DSN') ?? '');
    this.postHogKey = config.get<string>('POSTHOG_KEY') ?? '';
    this.postHogHost = (config.get<string>('POSTHOG_HOST') || 'https://eu.i.posthog.com').replace(/\/+$/, '');
    const base = config.get<string>('APP_BASE_URL') ?? '';
    this.server = base ? base.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : 'productivity-platform';
  }

  /** What the apps should report; they ask before sending anything (GET /version). */
  get wants() {
    return { errors: Boolean(this.sentry), usage: Boolean(this.postHogKey) };
  }

  async error(report: ErrorReport, now = Date.now()): Promise<void> {
    if (!this.sentry || !this.underLimit(now)) return;
    await this.deliver('Sentry', this.sentry.url, sentryEnvelope(report, this.server), {
      'Content-Type': 'application/x-sentry-envelope',
      'X-Sentry-Auth': `Sentry sentry_version=7, sentry_client=productivity-platform/1.0, sentry_key=${this.sentry.key}`,
    });
  }

  async screen(view: ScreenView): Promise<void> {
    if (!this.postHogKey) return;
    await this.deliver('PostHog', `${this.postHogHost}/i/v0/e/`, JSON.stringify(postHogEvent(view, this.postHogKey, this.server)), {
      'Content-Type': 'application/json',
    });
  }

  private underLimit(now: number) {
    if (now - this.minute.startedAt >= 60_000) this.minute = { startedAt: now, sent: 0 };
    this.minute.sent += 1;
    return this.minute.sent <= ERRORS_PER_MINUTE;
  }

  private async deliver(service: string, url: string, body: string, headers: Record<string, string>) {
    try {
      await this.post(url, headers, body);
    } catch (error) {
      // The reason only, never the address: a key is part of it.
      this.logger.warn(`${service} did not take a report: ${error instanceof Error ? error.message : 'unknown'}`);
    }
  }
}
