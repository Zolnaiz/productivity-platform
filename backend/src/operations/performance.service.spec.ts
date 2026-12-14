/**
 * PerformanceService.updateKpi: what a person may change on their own KPI,
 * and when a manager's confirmation of it stops standing.
 *
 * The repositories are plain mocks; the scorecard the service answers with is
 * stubbed, since only the saved KPI matters here.
 */
import { PerformanceService } from './performance.service';

const repository = () => ({ findOne: jest.fn(), save: jest.fn(async (value: unknown) => value), softRemove: jest.fn() });

const createService = () => {
  const kpis = repository();
  const others = Array.from({ length: 6 }, repository);
  const service = new (PerformanceService as any)(kpis, ...others) as PerformanceService;
  jest.spyOn(service, 'scorecard').mockResolvedValue({} as never);
  return { service, kpis };
};

const person = { id: 'u1', role: 'user', organizationId: 'org-1' };

const verifiedMilestoneKpi = () => ({
  id: 'k1',
  organizationId: 'org-1',
  userId: 'u1',
  source: 'manual',
  method: 'milestone',
  period: '2026-12',
  milestones: [
    { title: 'Draft', done: true },
    { title: 'Launch', done: false },
  ],
  verifiedBy: 'm1',
  verifiedAt: new Date('2026-12-01'),
});

describe('PerformanceService.updateKpi', () => {
  it('drops the confirmation when the person ticks different milestones', async () => {
    // Confirmed at one of two milestones, the KPI would otherwise read as a
    // confirmed 100% after the person ticks the second one themselves.
    const { service, kpis } = createService();
    kpis.findOne.mockResolvedValue(verifiedMilestoneKpi());

    await service.updateKpi('k1', { milestones: [true, true] }, person);

    expect(kpis.save).toHaveBeenCalledWith(
      expect.objectContaining({ verifiedBy: null, verifiedAt: null, milestones: [expect.objectContaining({ done: true }), expect.objectContaining({ done: true })] }),
    );
  });

  it('keeps the confirmation when the same ticks are sent again', async () => {
    const { service, kpis } = createService();
    kpis.findOne.mockResolvedValue(verifiedMilestoneKpi());

    await service.updateKpi('k1', { milestones: [true, false] }, person);

    expect(kpis.save).toHaveBeenCalledWith(expect.objectContaining({ verifiedBy: 'm1' }));
  });

  it('names a manager confirming their own KPI as self-review', async () => {
    const { service, kpis } = createService();
    kpis.findOne.mockResolvedValue({ ...verifiedMilestoneKpi(), verifiedBy: null, verifiedAt: null });

    await expect(service.updateKpi('k1', { verified: true }, { ...person, role: 'manager' })).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'SELF_REVIEW' }),
    });
    expect(kpis.save).not.toHaveBeenCalled();
  });
});
