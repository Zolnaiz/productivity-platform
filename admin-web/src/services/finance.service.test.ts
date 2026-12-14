/** Unit test for finance.service.ts: financeService demo storage. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api');
  return {
    ...actual,
    isDemoMode: () => true,
  };
});

describe('financeService demo storage', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
  });

  it('recovers default expenses when stored data is invalid JSON', async () => {
    localStorage.setItem('productivity-demo-expenses', '{broken-json');
    const { financeService } = await import('./finance.service');

    const expenses = await financeService.getExpenses();

    expect(expenses.length).toBeGreaterThan(0);
    expect(expenses[0]).toHaveProperty('amount');
    expect(localStorage.getItem('productivity-demo-expenses')).not.toBe('{broken-json');
  });

  it('leaves the demo person’s own claim to somebody else, as the server does', async () => {
    const { financeService } = await import('./finance.service');
    const own = await financeService.createExpense({ title: 'Gloves', category: 'materials', amount: 9000, status: 'submitted' } as never);

    await expect(financeService.updateExpense(own.id, { status: 'approved' })).rejects.toMatchObject({
      response: { data: { errorCode: 'SELF_REVIEW' } },
    });
    // Somebody else's claim (the seed's second) is theirs to decide.
    await expect(financeService.updateExpense('ex-2', { status: 'approved' })).resolves.toMatchObject({ status: 'approved' });
  });
});
