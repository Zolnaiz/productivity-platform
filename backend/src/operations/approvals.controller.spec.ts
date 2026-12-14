/**
 * Unit test for approvals.controller.ts: which requests a person may raise
 * straight from the route. Promotions, credit spending and job grades are
 * raised only by the services that check them first (approvals.ts
 * ASKABLE_REQUEST_TYPES), so the route refuses them before the service is asked.
 */
import { ApprovalsController } from './approvals.controller';

const createController = () => {
  const approvals = { create: jest.fn(async (type: string) => ({ id: 'r1', type })) };
  return { controller: new ApprovalsController(approvals as never), approvals };
};

const req = { user: { id: 'u1', organizationId: 'org-1', role: 'user' } };

describe('ApprovalsController raising a request', () => {
  it.each(['promotion', 'credit_spend', 'job_grade'])('refuses a %s raised past the service that checks it', async (type) => {
    const { controller, approvals } = createController();

    expect(() => controller.create({ type, amount: 1_000_000, title: 'Laptop', position: 'Director' }, req)).toThrow(
      expect.objectContaining({ status: 400 }),
    );
    expect(approvals.create).not.toHaveBeenCalled();
  });

  it('passes on a request a person may raise themselves', async () => {
    const { controller, approvals } = createController();

    await controller.create({ type: 'skill', name: 'Welding', level: 3 }, req);

    expect(approvals.create).toHaveBeenCalledWith('skill', { type: 'skill', name: 'Welding', level: 3 }, req.user);
  });
});
