/** Unit test for app.controller.ts: AppController metrics. */
import { NotFoundException } from '@nestjs/common';
import { AppController } from './app.controller';

const createController = (enableMetrics = false) => {
  const appService = {
    getHello: jest.fn(() => 'ok'),
  };
  const metricsService = {
    renderPrometheusMetrics: jest.fn(() => 'metrics 1\n'),
  };
  const configService = {
    get: jest.fn((key: string) => (key === 'ENABLE_METRICS' ? enableMetrics : undefined)),
  };

  return {
    controller: new AppController(appService as any, metricsService as any, configService as any),
    metricsService,
  };
};

describe('AppController metrics', () => {
  it('hides metrics unless explicitly enabled', () => {
    const { controller } = createController(false);

    expect(() => controller.getMetrics()).toThrow(NotFoundException);
  });

  it('renders metrics when enabled', () => {
    const { controller, metricsService } = createController(true);

    expect(controller.getMetrics()).toBe('metrics 1\n');
    expect(metricsService.renderPrometheusMetrics).toHaveBeenCalled();
  });
});

describe('AppController health', () => {
  const build = (query: () => Promise<unknown>) =>
    new AppController({} as any, {} as any, { get: () => undefined } as any, { query } as any);

  it('is ok while the database answers', async () => {
    await expect(build(() => Promise.resolve([{ '?column?': 1 }])).healthCheck()).resolves.toMatchObject({ status: 'ok', database: 'ok' });
  });

  it('is unavailable (503) when the database does not answer, so Docker and the watchdog see it', async () => {
    await expect(build(() => Promise.reject(new Error('connection refused'))).healthCheck()).rejects.toMatchObject({ status: 503 });
  });
});

describe('AppController version', () => {
  const build = (settings: Record<string, string>) =>
    new AppController({} as any, {} as any, { get: (key: string) => settings[key] } as any);

  it('asks nothing of the phones until the operator says so', () => {
    expect(build({ APP_MIN_VERSION: '' }).getVersion().app).toEqual({ minimum: null, latest: null, downloadUrl: null });
  });

  it('tells the phones the oldest version that works, the newest, and where to get it', () => {
    const settings = { APP_MIN_VERSION: '1.1.0', APP_LATEST_VERSION: '1.2.0', APP_DOWNLOAD_URL: 'https://example.com/app' };
    expect(build(settings).getVersion().app).toEqual({ minimum: '1.1.0', latest: '1.2.0', downloadUrl: 'https://example.com/app' });
  });
});

describe('AppController Android App Links', () => {
  const FINGERPRINT = Array.from({ length: 32 }, (_, index) => index.toString(16).padStart(2, '0')).join(':');
  const build = (settings: Record<string, string>) =>
    new AppController({} as any, {} as any, { get: (key: string) => settings[key] } as any);

  it('lists no app until a signing certificate is configured, so labels keep opening the web page', () => {
    expect(build({}).assetLinks()).toEqual([]);
    expect(build({ ANDROID_CERT_SHA256: '  ' }).assetLinks()).toEqual([]);
  });

  it('lets the configured app open the site’s links when it is signed with one of the listed certificates', () => {
    const statement = build({
      ANDROID_APP_PACKAGE: 'mn.bilzeno.productivity',
      ANDROID_CERT_SHA256: `${FINGERPRINT}, ${FINGERPRINT.replace(/^00/, 'ff')}`,
    }).assetLinks();

    expect(statement).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'mn.bilzeno.productivity',
          // Upper case, as Android compares them.
          sha256_cert_fingerprints: [FINGERPRINT.toUpperCase(), FINGERPRINT.replace(/^00/, 'FF').toUpperCase()],
        },
      },
    ]);
  });
});
