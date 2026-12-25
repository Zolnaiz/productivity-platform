/** Unit test for action.service.ts: documents waiting for review, and one's own returned documents. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actionService } from './action.service';

const sources = vi.hoisted(() => ({ tasks: vi.fn(), runs: vi.fn(), expenses: vi.fn() }));
vi.mock('./operations.service', () => ({
  operationsService: { getProjects: vi.fn().mockResolvedValue([]), getTasks: sources.tasks, getAuditRuns: sources.runs },
}));
vi.mock('./requests.service', () => ({ requestsService: { list: vi.fn().mockResolvedValue({ mine: [], toMe: [], waitingForMe: 0 }) } }));
vi.mock('./assessment.service', () => ({ assessmentService: { getResponses: vi.fn().mockResolvedValue([]) } }));
vi.mock('./finance.service', () => ({ financeService: { getExpenses: sources.expenses } }));

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
const task = (over: Record<string, unknown>) => ({
  id: 't', title: 'Wiring diagram', status: 'in_progress', priority: 'medium', assigneeId: 'ana', ...over,
});

describe('actionService checks', () => {
  it('asks for action on the last check of an area only: a later one that passed has settled the earlier', async () => {
    sources.tasks.mockResolvedValue([]);
    sources.expenses.mockResolvedValue([]);
    sources.runs.mockResolvedValue([
      { id: 'a-old', zoneId: 'a', score: 60, createdAt: daysAgo(14) },
      { id: 'a-new', zoneId: 'a', score: 90, createdAt: daysAgo(7) },
      { id: 'b-old', zoneId: 'b', score: 80, createdAt: daysAgo(14) },
      { id: 'b-new', zoneId: 'b', score: 65, createdAt: daysAgo(7) },
      { id: 'no-area', score: 70, createdAt: daysAgo(30) },
    ]);

    const checks = (await actionService.getActionItems()).filter((item) => item.type === 'audit');
    expect(checks.map(({ id, path }) => [id, path]).sort()).toEqual([
      ['audit-b-new', '/fives?show=below'],
      ['audit-no-area', '/fives'],
    ]);
  });
});

describe('actionService review items', () => {
  beforeEach(() => {
    sources.runs.mockResolvedValue([]);
    sources.expenses.mockResolvedValue([]);
    sources.tasks.mockResolvedValue([
      task({ id: 'fresh', reviewStatus: 'submitted', submittedAt: daysAgo(0) }),
      task({ id: 'stale', reviewStatus: 'submitted', submittedAt: daysAgo(3) }),
      task({ id: 'mine', assigneeId: 'mgr', reviewStatus: 'submitted', submittedAt: daysAgo(5) }),
      task({ id: 'back', reviewStatus: 'returned', reviewNote: 'Label the breakers' }),
    ]);
  });

  it('lists other people’s documents waiting for a reviewer, urgent after two days, never their own', async () => {
    const items = await actionService.getActionItems({ id: 'mgr', canReview: true });
    const reviews = items.filter((item) => item.id.startsWith('review-'));
    expect(reviews.map((item) => item.id).sort()).toEqual(['review-fresh', 'review-stale']);
    expect(reviews.find((item) => item.id === 'review-stale')?.priority).toBe('high');
    expect(reviews.find((item) => item.id === 'review-fresh')?.priority).toBe('medium');
  });

  it('shows nothing to review to somebody without the permission', async () => {
    const items = await actionService.getActionItems({ id: 'ana', canReview: false });
    expect(items.some((item) => item.id.startsWith('review-'))).toBe(false);
  });

  it('tells the author their documents came back, with the reason', async () => {
    const items = await actionService.getActionItems({ id: 'ana' });
    const returned = items.find((item) => item.id === 'returned-back');
    expect(returned).toMatchObject({ type: 'review', priority: 'high', meta: 'Label the breakers' });
  });
});

describe('actionService for somebody who may not read every list', () => {
  const refused = { response: { status: 403, data: { errorCode: 'ACCESS_DENIED' } } };

  beforeEach(() => {
    sources.tasks.mockResolvedValue([task({ id: 'open' })]);
  });

  it('lists what a viewer may read: expenses are not theirs, their page still opens', async () => {
    sources.expenses.mockRejectedValue(refused);

    const items = await actionService.getActionItems({ id: 'viewer' });

    expect(items.map((item) => item.id)).toEqual(['task-open']);
  });

  it('still fails when the server does, so the page can say so', async () => {
    sources.expenses.mockRejectedValue({ response: { status: 500 } });

    await expect(actionService.getActionItems({ id: 'viewer' })).rejects.toBeTruthy();
  });
});
