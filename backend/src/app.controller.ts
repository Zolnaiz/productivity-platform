/**
 * Unauthenticated service endpoints: /health (Docker and watchdog probe; 503 when the database does not answer, so a
 * backend that runs but cannot save anything is not reported healthy), /version (package name, version and
 * environment), /metrics (Prometheus text from MetricsService, only when ENABLE_METRICS is true) and
 * /.well-known/assetlinks.json (Android App Links; nginx.conf serves it at the site's root).
 */
import { Controller, Get, Header, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { AppService } from './app.service';
import { MetricsService } from './shared/metrics/metrics.service';
import { TelemetryService } from './shared/telemetry/telemetry.service';
import { apiError, ErrorCode } from './shared/errors/api-error';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly metricsService: MetricsService,
    private readonly configService: ConfigService,
    /** Optional so the controller can be built without a database in a unit test. */
    @Optional() private readonly dataSource?: DataSource,
    @Optional() private readonly telemetry?: TelemetryService,
  ) {}

  /** Whether the database answers a trivial query within 3 seconds. */
  private async databaseAnswers() {
    if (!this.dataSource) return true;
    const timeout = new Promise<false>((resolve) => setTimeout(() => resolve(false), 3000).unref());
    const query = this.dataSource.query('SELECT 1').then(
      () => true,
      () => false,
    );
    return Promise.race([query, timeout]);
  }

  @Get()
  getHello(): string {
    return this.appService.getHello();
  }

  @Get('health')
  async healthCheck() {
    if (!(await this.databaseAnswers())) {
      throw new ServiceUnavailableException({ message: 'The database does not answer.', status: 'error', database: 'unreachable' });
    }
    return {
      status: 'ok',
      database: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  }

  /**
   * This server's version, `app`: what it asks of the phones that use it (APP_* in env.validation.ts), and
   * `telemetry`: which reports it wants from the apps (none unless Sentry or PostHog is set up).
   */
  @Get('version')
  getVersion() {
    const setting = (key: string) => this.configService.get<string>(key) || null;
    return {
      version: process.env.npm_package_version || '1.0.0',
      name: process.env.npm_package_name || 'productivity-platform',
      environment: process.env.NODE_ENV || 'development',
      app: {
        minimum: setting('APP_MIN_VERSION'),
        latest: setting('APP_LATEST_VERSION'),
        downloadUrl: setting('APP_DOWNLOAD_URL'),
      },
      telemetry: this.telemetry?.wants ?? { errors: false, usage: false },
    };
  }

  /**
   * The Digital Asset Links statement that lets the Android app open this site's zone links
   * (`/zone/<plan>/<zone>`, the QR code on every 5S label) instead of the browser.
   *
   * Android fetches it from `https://<host>/.well-known/assetlinks.json` when the app is installed, and opens the
   * links in the app only if a fingerprint here matches the certificate the installed app was signed with. So the
   * fingerprints are configuration (ANDROID_CERT_SHA256), never guessed: with none, the list is empty and labels
   * keep opening the web page.
   */
  @Get('.well-known/assetlinks.json')
  assetLinks() {
    const fingerprints = String(this.configService.get('ANDROID_CERT_SHA256') ?? '')
      .split(',')
      .map((value) => value.trim().toUpperCase())
      .filter(Boolean);
    if (!fingerprints.length) return [];
    return [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: this.configService.get('ANDROID_APP_PACKAGE') || 'mn.bilzeno.productivity',
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ];
  }

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4; charset=utf-8')
  getMetrics() {
    if (this.configService.get('ENABLE_METRICS') !== true) {
      throw apiError(ErrorCode.MetricsDisabled);
    }

    return this.metricsService.renderPrometheusMetrics();
  }
}
