/**
 * Unit test for me.service.ts: how the M&E framework reads each counted indicator from the monthly reports and the
 * productivity accounts, how typed values are kept and refused, what removing a pillar leaves, the sector setting,
 * and the relationship request. The arithmetic itself is me-framework.spec.ts's; this is the wiring around it.
 */
import { MeService } from './me.service';
import { clockFrom } from './organization-clock';
import { seriesMonths } from './me-framework';
import { todayIn } from './task-completion';

const repository = () => ({
  find: jest.fn(async (_options?: any) => [] as unknown[]),
  findOne: jest.fn(async (_options?: any) => null as unknown),
  count: jest.fn(async () => 0),
  create: jest.fn((value) => value),
  save: jest.fn(async (value) => value),
  softRemove: jest.fn(async (value) => value),
  update: jest.fn(async () => ({ affected: 1 })),
});

const user = { id: 'u1', organizationId: 'org-1', role: 'admin' };

// The month the service takes as "now": the organisation's own, with no settings.
const currentMonth = () => todayIn(clockFrom(undefined).timeZone).slice(0, 7);

/** A month in which everything was measured, and one in which nothing was. */
const measuredReport = {
  measurements: {
    onTimeDelivery: { value: 90 },
    lateWork: { value: 2 },
    zoneAuditScore: { value: 80 },
    fixClosureDays: { value: 5 },
    checkinRate: { value: 60 },
    workLinkage: { value: 70 },
  },
  totals: { plannedTasks: 4, plannedCompleted: 3, totalHours: 12.34 },
  people: [{ userId: 'u1', hours: 10 }],
};
const emptyReport = {
  measurements: {
    onTimeDelivery: { value: null },
    lateWork: { value: null },
    zoneAuditScore: { value: null },
    fixClosureDays: { value: null },
    checkinRate: { value: null },
    workLinkage: { value: null },
  },
  totals: { plannedTasks: 0, plannedCompleted: 0, totalHours: 0 },
  people: [],
};

const indicator = (id: string, source: string, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Indicator ${id}`,
  unit: '%',
  direction: 'higher',
  source,
  weight: 1,
  forecastMethod: 'linear',
  ...extra,
});

const createService = () => {
  const repositories = {
    pillars: repository(),
    indicators: repository(),
    values: repository(),
    outputs: repository(),
    departments: repository(),
    users: repository(),
    organizations: repository(),
  };
  const archive = { monthlyReport: jest.fn(async (_user: unknown, month: string) => (month === '2026-06' ? measuredReport : emptyReport)) };
  const service = new MeService(
    repositories.pillars as any,
    repositories.indicators as any,
    repositories.values as any,
    repositories.outputs as any,
    repositories.departments as any,
    repositories.users as any,
    repositories.organizations as any,
    archive as any,
  );
  return { service, repositories, archive };
};

describe('MeService', () => {
  it('refuses a request with no organization', async () => {
    const { service } = createService();

    await expect(service.choices({ id: 'u1' })).rejects.toMatchObject({ response: { errorCode: 'AUTH_ORGANIZATION_REQUIRED' } });
  });

  describe('reading the framework', () => {
    it('reads each counted indicator from its month’s report, and nothing from a month that measured nothing', async () => {
      const { service, repositories } = createService();
      const sources = ['on_time_rate', 'late_days', 'audit_score', 'fix_days', 'checkin_rate', 'work_linkage', 'completion_rate', 'hours'];
      repositories.indicators.find.mockResolvedValue(sources.map((source) => indicator(source, source)));

      const framework = await service.framework(user, { from: '2026-05', to: '2026-06' });

      expect(framework.months).toEqual(['2026-05', '2026-06']);
      const byId = Object.fromEntries(framework.indicators.map((item) => [item.id, item.series.map((point) => point.value)]));
      expect(byId).toEqual({
        on_time_rate: [null, 90],
        late_days: [null, 2],
        audit_score: [null, 80],
        fix_days: [null, 5],
        checkin_rate: [null, 60],
        work_linkage: [null, 70],
        completion_rate: [null, 75],
        hours: [null, 12.3],
      });
      // Typed values are not read when no indicator is typed.
      expect(repositories.values.find).not.toHaveBeenCalled();
    });

    it('reads output per hour from the department’s typed output and its people’s hours', async () => {
      const { service, repositories } = createService();
      repositories.indicators.find.mockResolvedValue([
        indicator('line', 'output_per_hour', { departmentId: 'd1' }),
        indicator('whole', 'output_per_hour'),
      ]);
      repositories.departments.find.mockResolvedValue([{ id: 'd1', name: 'Line 2' }]);
      repositories.users.find.mockResolvedValue([{ id: 'u1', departmentId: 'd1', isActive: true }]);
      repositories.outputs.find.mockResolvedValue([{ departmentId: 'd1', period: '2026-06', output: 1_000_000, payroll: null }]);

      const framework = await service.framework(user, { from: '2026-05', to: '2026-06' });

      // 1,000,000 of output over the 10 hours u1 worked in Line 2.
      expect(framework.indicators.find((item) => item.id === 'line')?.series).toEqual([
        { period: '2026-05', value: null },
        { period: '2026-06', value: 100_000 },
      ]);
      expect(framework.indicators.find((item) => item.id === 'whole')?.series[1].value).toBe(100_000);
    });

    it('builds no report for a month that has not come yet', async () => {
      const { service, repositories, archive } = createService();
      repositories.indicators.find.mockResolvedValue([indicator('k1', 'on_time_rate')]);

      await service.framework(user, { from: '2026-05', to: '2099-01' });

      expect(archive.monthlyReport.mock.calls.every(([, month]) => month <= currentMonth())).toBe(true);
    });
  });

  describe('the productivity accounts', () => {
    it('lists the departments, the notes typed with an output, and the national comparison', async () => {
      const { service, repositories } = createService();
      repositories.departments.find.mockResolvedValue([{ id: 'd1', name: 'Line 2' }]);
      repositories.outputs.find.mockResolvedValue([
        { departmentId: 'd1', period: '2026-06', output: 500, note: 'Peak month' },
        { departmentId: 'd1', period: '2026-05', output: 400, note: '' },
      ]);

      const accounts = await service.productivity(user, { from: '2026-05', to: '2026-06' });

      expect(accounts.months).toEqual(['2026-05', '2026-06']);
      expect(accounts.departments).toEqual([{ id: 'd1', name: 'Line 2' }]);
      expect(accounts.notes).toEqual([{ departmentId: 'd1', period: '2026-06', note: 'Peak month' }]);
      expect(accounts.benchmark.sector).toBeNull();
      expect(accounts.benchmark.sectors.length).toBeGreaterThan(0);
    });

    it('takes an output only for a past or current month of one of the organization’s departments', async () => {
      const { service, repositories } = createService();

      await expect(service.saveOutput(user, 'd1', '2099-01', { output: 1 })).rejects.toMatchObject({ response: { errorCode: 'VALIDATION_FAILED' } });
      await expect(service.saveOutput(user, 'd1', '2026-06', { output: 1 })).rejects.toMatchObject({ response: { errorCode: 'RESOURCE_NOT_FOUND' } });

      repositories.departments.findOne.mockResolvedValue({ id: 'd1' });
      const saved = await service.saveOutput(user, 'd1', '2026-06', { output: 1200, note: 'Counted at the gate' });

      expect(saved).toMatchObject({ departmentId: 'd1', period: '2026-06', output: 1200 });
      expect(repositories.outputs.save).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'org-1', enteredBy: 'u1' }));
    });

    it('sets the sector to compare with, clears it, and refuses one that does not exist', async () => {
      const { service, repositories } = createService();
      // The setting is written in one statement (organization-settings.ts), which answers the row it changed.
      const query = jest.fn(async () => [{ id: 'org-1' }]);
      Object.assign(repositories.organizations, { query });

      await expect(service.setSector(user, { sector: 'not-a-sector' })).rejects.toMatchObject({ response: { errorCode: 'VALIDATION_FAILED' } });
      expect(query).not.toHaveBeenCalled();
      await expect(service.setSector(user, { sector: '' })).resolves.toEqual({ sector: null });
      expect(query).toHaveBeenCalledWith(expect.stringContaining('jsonb_set'), [['me'], JSON.stringify({ sector: null }), 'org-1']);
    });
  });

  describe('changing the framework', () => {
    it('keeps the indicators of a removed pillar, under no pillar', async () => {
      const { service, repositories } = createService();
      repositories.pillars.findOne.mockResolvedValue({ id: 'p1', organizationId: 'org-1' });

      await expect(service.removePillar(user, 'p1')).resolves.toEqual({ removed: true });

      expect(repositories.indicators.update).toHaveBeenCalledWith({ organizationId: 'org-1', pillarId: 'p1' }, { pillarId: null });
      expect(repositories.pillars.softRemove).toHaveBeenCalled();
    });

    it('refuses an indicator under a pillar or a department from elsewhere', async () => {
      const { service } = createService();

      await expect(service.createIndicator(user, { name: 'Scrap', source: 'manual', pillarId: 'p-other' })).rejects.toMatchObject({
        response: { errorCode: 'RESOURCE_NOT_FOUND' },
      });
      await expect(service.createIndicator(user, { name: 'Scrap', source: 'manual', departmentId: 'd-other' })).rejects.toMatchObject({
        response: { errorCode: 'RESOURCE_NOT_FOUND' },
      });
    });

    it('stops at the most indicators a framework may have', async () => {
      const { service, repositories } = createService();
      repositories.indicators.count.mockResolvedValue(60);

      await expect(service.createIndicator(user, { name: 'One more', source: 'manual' })).rejects.toMatchObject({
        response: { errorCode: 'VALIDATION_FAILED' },
      });
    });
  });

  describe('typed values', () => {
    it('keeps a typed value, and refuses one for an indicator the platform counts itself', async () => {
      const { service, repositories } = createService();
      repositories.indicators.findOne.mockResolvedValueOnce(indicator('k1', 'on_time_rate'));

      await expect(service.saveValue(user, 'k1', '2026-06', { value: 5 })).rejects.toMatchObject({ response: { errorCode: 'VALIDATION_FAILED' } });

      repositories.indicators.findOne.mockResolvedValue(indicator('scrap', 'manual'));
      await expect(service.saveValue(user, 'scrap', '2026-6', { value: 5 })).rejects.toMatchObject({ response: { errorCode: 'VALIDATION_FAILED' } });
      await expect(service.saveValue(user, 'scrap', '2026-06', { value: 'lots' })).rejects.toMatchObject({ response: { errorCode: 'VALIDATION_FAILED' } });
      await expect(service.saveValue(user, 'scrap', '2026-06', { value: '4.5' })).resolves.toEqual({
        indicatorId: 'scrap',
        period: '2026-06',
        value: 4.5,
      });
    });

    it('removes a typed value that exists, and says so when there is none', async () => {
      const { service, repositories } = createService();
      repositories.indicators.findOne.mockResolvedValue(indicator('scrap', 'manual'));

      await expect(service.removeValue(user, 'scrap', '2026-06')).rejects.toMatchObject({ response: { errorCode: 'RESOURCE_NOT_FOUND' } });

      repositories.values.findOne.mockResolvedValue({ id: 'v1' });
      await expect(service.removeValue(user, 'scrap', '2026-06')).resolves.toEqual({ removed: true });
      expect(repositories.values.softRemove).toHaveBeenCalledWith({ id: 'v1' });
    });
  });

  describe('relationships', () => {
    it('refuses a request without the indicators to compare, too many of them, or one compared with itself', async () => {
      const { service } = createService();

      for (const input of [{ indicatorId: 'y' }, { indicatorId: 'y', withIds: ['a', 'b', 'c', 'd'] }, { indicatorId: 'y', withIds: ['y'] }]) {
        await expect(service.relationship(user, input)).rejects.toMatchObject({ response: { errorCode: 'VALIDATION_FAILED' } });
      }
    });

    it('fits one typed indicator against another over the months both were measured', async () => {
      const { service, repositories } = createService();
      repositories.indicators.findOne.mockImplementation(async ({ where }: any) => indicator(where.id, 'manual'));
      // Two years of both: y rises two for every one of x, give or take.
      const months = seriesMonths(currentMonth());
      repositories.values.find.mockResolvedValue(
        months.flatMap((period, index) => [
          { indicatorId: 'x', period, value: index },
          { indicatorId: 'y', period, value: 2 * index + (index % 3) },
        ]),
      );

      const result = await service.relationship(user, { indicatorId: 'y', withIds: ['x', 'x'] });

      expect(result).toMatchObject({ indicatorId: 'y', withIds: ['x'], observations: months.length });
      expect(result.regression).not.toBeNull();
    });
  });
});
