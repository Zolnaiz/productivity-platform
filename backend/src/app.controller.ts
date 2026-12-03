/**
 * Unauthenticated service endpoints: /health (Docker and watchdog probe; 503 when the database does not answer, so a
 * backend that runs but cannot save anything is not reported healthy), /version (package name, version and
 * environment) and /metrics (Prometheus text from MetricsService, only when ENABLE_METRICS is true).
 */
import { Controller, Get, Header, Optional, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { AppService } from './app.service';
import { MetricsService } from './shared/metrics/metrics.service';
import { apiError, ErrorCode } from './shared/errors/api-error';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly metricsService: MetricsService,
    private readonly configService: ConfigService,
    /** Optional so the controller can be built without a database in a unit test. */
    @Optional() private readonly dataSource?: DataSource,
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

  @Get('version')
  getVersion() {
    return {
      version: process.env.npm_package_version || '1.0.0',
      name: process.env.npm_package_name || 'productivity-platform',
      environment: process.env.NODE_ENV || 'development',
    };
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
