/**
 * Unit test for the services' `fallback` helpers: a real server's refusal (403, 400, 404) reaches the page as
 * the server's own error, not as a generic "offline" one, and a real session does not read or seed demo data.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signInWithToken } from '../test/session';

const apiMocks = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('./api', async () => ({
  ...(await vi.importActual<typeof import('./api')>('./api')),
  get: apiMocks.get,
}));

/** What axios rejects with when the server answered: the page reads `response` for the message. */
const refusal = () => Object.assign(new Error('Request failed with status code 403'), { response: { status: 403 } });

const calls: Array<[string, () => Promise<unknown>]> = [
  ['operations', async () => (await import('./operations.service')).operationsService.getProjects()],
  ['finance', async () => (await import('./finance.service')).financeService.getExpenses()],
  ['assessment', async () => (await import('./assessment.service')).assessmentService.getTemplates()],
  ['productivity', async () => (await import('./productivity.service')).productivityService.getBadges()],
  ['5S layout', async () => (await import('./fiveSLayout.service')).fiveSLayoutService.getPlan()],
];

describe('a real server refusing a request', () => {
  beforeEach(async () => {
    vi.resetModules();
    apiMocks.get.mockReset();
    localStorage.clear();
    await signInWithToken();
  });

  it.each(calls)('%s passes the server error on unchanged', async (_name, call) => {
    const error = refusal();
    apiMocks.get.mockRejectedValue(error);

    await expect(call()).rejects.toBe(error);
  });

  it.each(calls)('%s leaves the demo data unread for a real session', async (_name, call) => {
    apiMocks.get.mockResolvedValue([]);

    await call().catch(() => undefined);

    const demoKeys = Object.keys(localStorage).filter((key) => key.includes('demo'));
    expect(demoKeys).toEqual([]);
  });
});
