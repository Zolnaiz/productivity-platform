/**
 * PerformanceService.scorecard: the K1 on-time KPI counts a task as finished on
 * the workspace's own day (its Settings time zone), not the server's, so work
 * finished near midnight is credited to the right side of its due date.
 */
import { PerformanceService } from './performance.service';

const repository = () => ({ find: jest.fn(), findOne: jest.fn() });

/** Due 2026-12-10, finished 17:30 UTC that day: 01:30 on the 11th in Ulaanbaatar. */
const lateInUlaanbaatar = { dueDate: '2026-12-10', completedAt: new Date('2026-12-10T17:30:00Z') };

const scorecardIn = async (timezone: string) => {
  const [kpis, reviews, feedback, tasks, audits, users, departments, organizations] = Array.from({ length: 8 }, repository);
  users.findOne.mockResolvedValue({ id: 'u1', departmentId: null });
  kpis.find.mockResolvedValue([{ id: 'k1', organizationId: 'org-1', userId: 'u1', source: 'k1_on_time', method: 'higher', period: '2026-12', target: 90, weight: 100 }]);
  tasks.find.mockResolvedValue([lateInUlaanbaatar]);
  organizations.findOne.mockResolvedValue({ id: 'org-1', settings: { timezone } });
  const service = new (PerformanceService as any)(kpis, reviews, feedback, tasks, audits, users, departments, undefined, organizations) as PerformanceService;
  const card = await service.scorecard('u1', '2026-12', { id: 'u1', role: 'user', organizationId: 'org-1' });
  return card.kpis[0].actual;
};

describe('PerformanceService.scorecard on-time KPI', () => {
  it('counts the task late where the workspace had already reached the next day', async () => {
    expect(await scorecardIn('Asia/Ulaanbaatar')).toBe(0);
  });

  it('counts the same task on time in a workspace still on its due day', async () => {
    expect(await scorecardIn('UTC')).toBe(100);
  });
});
