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
