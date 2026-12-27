import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A fresh module per test: what the server wants is asked once per page load. */
const load = async (telemetry?: { errors: boolean; usage: boolean }) => {
  vi.resetModules();
  const fetch = vi.fn().mockResolvedValue({ json: async () => ({ success: true, data: { version: '1.0.0', telemetry } }) });
  vi.stubGlobal('fetch', fetch);
  const module = await import('./telemetry');
  const sent = () => fetch.mock.calls.filter(([url]) => url.includes('/telemetry/')).map(([url, init]) => ({ url, body: JSON.parse(init.body) }));
  return { ...module, sent };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('telemetry', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.unstubAllGlobals());

  it('sends nothing unless the server asks for it', async () => {
    const { reportError, useScreenCount, sent } = await load();
    const Page = () => (useScreenCount(), null);
    render(<MemoryRouter initialEntries={['/tasks']}><Page /></MemoryRouter>);
    await reportError(new Error('x'));
    await settle();
    expect(sent()).toEqual([]);
  });

  it('reports an error once, by its class and place, never its message', async () => {
    const { reportError, sent } = await load({ errors: true, usage: false });
    const error = new TypeError('bat@example.mn');
    await reportError(error);
    await reportError(error);
    expect(sent()).toHaveLength(1);
    expect(sent()[0]).toMatchObject({ url: '/api/telemetry/errors', body: { platform: 'web', type: 'TypeError' } });
    expect(sent()[0].body.stack).toContain('telemetry.test');
    expect(JSON.stringify(sent())).not.toContain('bat@example.mn');
  });

  it('leaves out failed requests, and everything in the demo', async () => {
    const { reportError, sent } = await load({ errors: true, usage: true });
    await reportError(Object.assign(new Error('Network Error'), { isAxiosError: true }));
    await reportError('a string');
    localStorage.setItem('demoSession', 'true');
    await reportError(new Error('demo'));
    expect(sent()).toEqual([]);
  });

  it('counts a page with an id that names nobody', async () => {
    const { useScreenCount, sent } = await load({ errors: false, usage: true });
    const Page = () => (useScreenCount(), null);
    render(<MemoryRouter initialEntries={['/tasks?q=Bat']}><Page /></MemoryRouter>);
    await settle();
    expect(sent()).toHaveLength(1);
    expect(sent()[0].body).toEqual({
      platform: 'web',
      screen: '/tasks',
      visit: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/),
    });
  });
});
