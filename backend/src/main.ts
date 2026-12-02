/**
 * Process entry point: builds the Nest app from AppModule, applies app-config (CORS, cookies, validation, security
 * headers, global prefix) and starts listening. Everything configurable lives in app-config.ts so tests share it.
 */
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import * as compression from 'compression';
import helmet from 'helmet';
import * as morgan from 'morgan';

import { AppModule } from './app.module';
import { configureRequestHandling } from './app-config';
import { MetricsService } from './shared/metrics/metrics.service';
import { AlertService } from './shared/alerts/alert.service';

const toBoolean = (value: unknown) => value === true || String(value).toLowerCase() === 'true';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const configService = app.get(ConfigService);
  const nodeEnv = configService.get('NODE_ENV', 'development');
  const isProduction = nodeEnv === 'production';
  const enableSwagger = !isProduction || toBoolean(configService.get('ENABLE_SWAGGER'));
  const corsOrigins = configService
    .get<string>('CORS_ORIGINS', '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(
    helmet({
      contentSecurityPolicy: isProduction ? undefined : false,
    }),
  );
  app.use(compression());

  if (nodeEnv === 'development') {
    app.use(morgan('dev'));
  }

  app.enableCors({
    origin: corsOrigins.length
      ? corsOrigins
      : isProduction
        ? false
        : [
            'http://localhost:3000',
            'http://localhost:3001',
            'http://127.0.0.1:3001',
            'http://localhost:5173',
            'http://127.0.0.1:5173',
          ],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'X-Device-Id',
      'X-App-Version',
      'X-Platform',
      'X-Request-Id',
      'X-Session-Cookie',
      'Idempotency-Key',
      'X-Expected',
    ],
    exposedHeaders: ['Content-Disposition', 'X-Request-Id'],
  });

  // The pipes, filters and interceptors a handler sits behind. Shared with the
  // HTTP tests, so what they exercise is what production runs.
  const alerts = app.get(AlertService);
  configureRequestHandling(app, app.get(MetricsService), alerts);

  /*
    What nobody caught is said to the operator (STATUS P1-13). A rejected promise leaves the process running;
    an uncaught exception leaves it in an unknown state, so after the alert is sent (or 5 s pass) it exits and
    Docker's restart policy starts a clean one - whose "started" alert says it came back.
  */
  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled rejection:', reason);
    void alerts.crash('unhandledRejection', reason);
  });
  process.on('uncaughtException', (error) => {
    console.error('Uncaught exception:', error);
    const exit = () => process.exit(1);
    setTimeout(exit, 5000).unref();
    alerts.crash('uncaughtException', error).finally(exit);
  });

  if (enableSwagger) {
    const config = new DocumentBuilder()
      .setTitle('Productivity Platform API')
      .setDescription('Productivity Platform REST API documentation')
      .setVersion('1.0')
      .addBearerAuth()
      .addTag('operations', 'Projects, tasks, work logs, audits, assessments, and expenses')
      .addTag('system', 'System health and configuration')
      .build();

    const document = SwaggerModule.createDocument(app, config);
    SwaggerModule.setup('api/docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
        tagsSorter: 'alpha',
        operationsSorter: 'alpha',
        docExpansion: 'none',
        filter: true,
        showRequestDuration: true,
      },
      customSiteTitle: 'Productivity Platform API Documentation',
      customfavIcon: '/favicon.ico',
    });
  }

  const port = configService.get('PORT') || 3000;
  const host = configService.get<string>('API_HOST', '0.0.0.0');
  await app.listen(port, host);

  console.log('==========================================');
  console.log('Productivity Platform Backend Started');
  console.log(`Environment: ${nodeEnv}`);
  console.log(`Listening on: ${host}:${port}`);
  console.log(`API Server: http://localhost:${port}`);
  console.log(`API Documentation: ${enableSwagger ? `http://localhost:${port}/api/docs` : 'disabled'}`);
  console.log(`Database: ${configService.get('DB_HOST')}:${configService.get('DB_PORT')}`);
  console.log(`Alerts: ${alerts.enabled ? 'webhook/e-mail' : 'log only (set ALERT_WEBHOOK_URL or ALERT_EMAIL)'}`);
  console.log('==========================================');
  void alerts.started(process.env.npm_package_version || '1.0.0');

  process.on('SIGTERM', async () => {
    console.log('SIGTERM signal received: closing HTTP server');
    await app.close();
    process.exit(0);
  });

  process.on('SIGINT', async () => {
    console.log('SIGINT signal received: closing HTTP server');
    await app.close();
    process.exit(0);
  });
}

bootstrap().catch((error) => {
  console.error('Failed to start application:', error);
  process.exit(1);
});
