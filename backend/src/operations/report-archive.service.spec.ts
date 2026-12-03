/** Unit test for report-archive.service.ts: a month that has been closed. */
import { clockFrom, previousMonth, ReportArchiveService } from './report-archive.service';
import { ReportsController } from './reports.controller';
import { selectMonthRecords } from './monthly-report';

const march = selectMonthRecords(
  {
    projects: [],
    tasks: [
      { id: 't1', assigneeId: 'u1', status: 'done', dueDate: '2026-03-10', completedAt: '2026-03-09T08:00:00.000Z' },
      { id: 't2', assigneeId: 'u2', status: 'done', dueDate: '2026-03-12', completedAt: '2026-03-11T08:00:00.000Z' },
    ],
    workLogs: [],
    timeEntries: [],
    auditRuns: [],
    assessmentResponses: [],
    expenses: [],
    dailyGoals: [],
  } as never,
  '2026-03',
);

const createService = () => {
  const closes = {
    findOne: jest.fn().mockResolvedValue(null),
    find: jest.fn().mockResolvedValue([]),
    create: jest.fn((value) => value),
    save: jest.fn((value) => Promise.resolve({ id: 'close-1', createdAt: new Date('2026-04-05'), ...value })),
    softRemove: jest.fn((value) => Promise.resolve(value)),
    update: jest.fn().mockResolvedValue({ affected: 1 }),
  };
  const organizations = {
    find: jest.fn().mockResolvedValue([{ id: 'org-1' }]),
    findOne: jest.fn().mockResolvedValue({ id: 'org-1', settings: {} }),
  };
  const operations = {
    resolveReportMonth: jest.fn((month?: string) => month || '2026-04'),
    monthlyReport: jest.fn().mockResolvedValue({ period: '2026-03', live: true }),
    monthRecords: jest.fn().mockResolvedValue(march),
    organizationRecords: jest.fn(),
  };
  const config = { get: jest.fn((_key: string, fallback?: unknown) => fallback) };
  const service = new ReportArchiveService(
    closes as never,
    organizations as never,
    operations as never,
    config as never,
  );

  return { service, closes, organizations, operations, config };
};

const manager = { id: 'manager-1', role: 'manager', organizationId: 'org-1' };
const aprilTenth = new Date('2026-04-10T09:00:00Z');

describe('a month that has been closed', () => {
  it('is counted live while it is open, on the organization’s clock', async () => {
    const { service, operations } = createService();

    const report = await service.monthlyReport(manager, '2026-03');

    expect(operations.monthRecords).toHaveBeenCalledWith(manager, '2026-03', 'Asia/Ulaanbaatar');
    expect(report).toMatchObject({ period: '2026-03', closed: null });
    expect(report.totals.completedTasks).toBe(2);
  });

  it('is read from what was stored, whatever has happened to the work since', async () => {
    // Both tasks were reopened after the close. The report that was handed in
    // still says they were done, because in March they were.
    const { service, closes, operations } = createService();
    closes.findOne.mockResolvedValue({ period: '2026-03', records: march, createdAt: new Date('2026-04-05'), closedBy: 'manager-1' });

    const report = await service.monthlyReport(manager, '2026-03');

    expect(operations.monthlyReport).not.toHaveBeenCalled();
    expect(report.totals.completedTasks).toBe(2);
    expect(report.closed).toMatchObject({ by: 'manager-1' });
  });

  it('still shows an employee only their own part', async () => {
    const { service, closes } = createService();
    closes.findOne.mockResolvedValue({ period: '2026-03', records: march, createdAt: new Date() });

    const report = await service.monthlyReport({ id: 'u1', role: 'user', organizationId: 'org-1' }, '2026-03');

    expect(report.completedTasks.map((task) => (task as { id: string }).id)).toEqual(['t1']);
    expect(report.measurements.onTimeDelivery).toEqual({ value: 100, numerator: 1, denominator: 1, excluded: 0 });
  });

  it('reads measurements using the stored clock after organization settings change', async () => {
    const { service, closes, organizations, operations } = createService();
    const records = selectMonthRecords({
      ...march,
      tasks: [{ id: 'edge', status: 'done', assigneeId: 'u1', dueDate: '2026-03-01', completedAt: '2026-02-28T18:00:00Z' }],
    } as never, '2026-03', 'Asia/Ulaanbaatar');
    closes.findOne.mockResolvedValue({ period: '2026-03', records, createdAt: new Date() });
    organizations.findOne.mockResolvedValue({ id: 'org-1', settings: { timezone: 'UTC' } });

    const report = await service.monthlyReport({ id: 'u1', role: 'user', organizationId: 'org-1' }, '2026-03');

    expect(operations.monthRecords).not.toHaveBeenCalled();
    expect(report.measurements).toMatchObject({
      timeZone: 'Asia/Ulaanbaatar', onTimeDelivery: { value: 100, numerator: 1, denominator: 1, excluded: 0 },
    });
  });

  it('cannot be closed while it is still running', async () => {
    // It would freeze a report with the rest of the month missing from it.
    const { service, closes } = createService();

    await expect(service.closeMonth(manager, '2026-04', aprilTenth)).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'REPORT_MONTH_NOT_ENDED' }),
    });
    expect(closes.save).not.toHaveBeenCalled();
  });

  it('lets a month be closed as soon as it has ended where the organization is', async () => {
    // 07:00 on 1 April in Ulaanbaatar; UTC still says 31 March.
    const { service, closes } = createService();

    await service.closeMonth(manager, '2026-03', new Date('2026-03-31T23:00:00Z'));

    expect(closes.save).toHaveBeenCalled();
  });

    it('refuses something that is not a month', async () => {
    const { service } = createService();

    await expect(service.closeMonth(manager, 'last-month', aprilTenth)).rejects.toBeDefined();
  });

  it('stores the whole team month, whoever closes it', async () => {
    const { service, closes, operations } = createService();

    await service.closeMonth(manager, '2026-03', aprilTenth);

    expect(operations.monthRecords).toHaveBeenCalledWith({ organizationId: 'org-1' }, '2026-03', 'Asia/Ulaanbaatar');
    expect(closes.save).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: 'org-1', period: '2026-03', closedBy: 'manager-1', records: march }),
    );
  });

  it('keeps the first close when a month is closed twice', async () => {
    const { service, closes } = createService();
    closes.findOne.mockResolvedValue({ period: '2026-03', records: march, createdAt: new Date() });

    await service.closeMonth(manager, '2026-03', aprilTenth);

    expect(closes.save).not.toHaveBeenCalled();
  });

  it('lets the other close stand when two land at once', async () => {
    const { service, closes } = createService();
    const theirs = { period: '2026-03', records: march, createdAt: new Date(), closedBy: 'someone-else' };
    closes.findOne
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(theirs)
      .mockResolvedValue(theirs);
    closes.save.mockRejectedValueOnce({ code: '23505' });

    const report = await service.closeMonth(manager, '2026-03', aprilTenth);

    expect(report.closed).toMatchObject({ by: 'someone-else' });
  });

  it('keeps the closed copy when a month is reopened, with who reopened it and why', async () => {
    // Soft-removed, so what people were shown before the correction can still
    // be found.
    const { service, closes } = createService();
    const closed = { id: 'close-1', period: '2026-03', records: march };
    closes.findOne.mockResolvedValueOnce(closed).mockResolvedValue(null);

    const report = await service.reopenMonth(manager, '2026-03', 'Two tasks were closed twice', aprilTenth);

    expect(closes.update).toHaveBeenCalledWith(
      { id: 'close-1', deletedAt: expect.anything() },
      { reopenedBy: 'manager-1', reopenReason: 'Two tasks were closed twice', deletedAt: aprilTenth },
    );
    expect(report).toMatchObject({ closed: null });
  });

  it('refuses to reopen a month that was never closed', async () => {
    const { service } = createService();

    await expect(service.reopenMonth(manager, '2026-03', 'reason')).rejects.toBeDefined();
  });

  it('refuses the second of two reopens of the same close', async () => {
    const { service, closes } = createService();
    closes.findOne.mockResolvedValueOnce({ id: 'close-1', period: '2026-03', records: march });
    closes.update.mockResolvedValueOnce({ affected: 0 });

    await expect(service.reopenMonth(manager, '2026-03', 'reason')).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'RESOURCE_NOT_FOUND' }),
    });
  });

  it('shows every closed version of a month next to the month as it reads now', async () => {
    const { service, closes, operations } = createService();
    closes.find.mockResolvedValue([
      {
        id: 'close-1',
        period: '2026-03',
        records: march,
        closedBy: null,
        createdAt: new Date('2026-04-05'),
        deletedAt: new Date('2026-04-10'),
        reopenedBy: 'manager-1',
        reopenReason: 'Task t2 was not finished',
      },
      // The close that stands now is the current version, not history.
      { id: 'close-2', period: '2026-03', records: march, createdAt: new Date('2026-04-11'), deletedAt: null },
    ]);
    // Since then t2 was reopened, so the month now counts one task done.
    operations.monthRecords.mockResolvedValue({ ...march, tasks: [march.tasks[0]] });

    const history = await service.monthHistory(manager, '2026-03');

    expect(closes.find).toHaveBeenCalledWith(expect.objectContaining({ withDeleted: true }));
    expect(history.versions).toHaveLength(1);
    expect(history.versions[0]).toMatchObject({
      closedBy: null,
      reopenedBy: 'manager-1',
      reopenReason: 'Task t2 was not finished',
      figures: { completedTasks: 2, onTimeDelivery: 100 },
    });
    expect(history.current?.figures).toMatchObject({ completedTasks: 1 });
  });

  it('refuses a history for something that is not a month', async () => {
    const { service } = createService();

    await expect(service.monthHistory(manager, 'March')).rejects.toBeDefined();
  });

  it('lists the closed months without their records', async () => {
    const { service, closes } = createService();
    closes.find.mockResolvedValue([{ period: '2026-03', createdAt: new Date('2026-04-05'), closedBy: null }]);

    const list = await service.listClosed(manager);

    expect(list).toEqual([{ period: '2026-03', closedAt: new Date('2026-04-05'), closedBy: null }]);
    expect(closes.find.mock.calls[0][0].select).not.toHaveProperty('records');
  });
});

describe('closing last month without being asked', () => {
  it('waits until the fifth, for the late work logs and receipts', async () => {
    const { service, closes } = createService();

    await service.closePreviousMonth(new Date('2026-04-04T06:30:00Z'));

    expect(closes.save).not.toHaveBeenCalled();
  });

  it('closes last month for every organization that has not', async () => {
    const { service, closes, organizations } = createService();
    organizations.find.mockResolvedValue([{ id: 'org-1' }, { id: 'org-2' }]);
    closes.findOne.mockImplementation(({ where }) =>
      Promise.resolve(where.organizationId === 'org-2' ? { period: '2026-03' } : null),
    );

    await service.closePreviousMonth(new Date('2026-04-05T06:30:00Z'));

    expect(closes.save).toHaveBeenCalledTimes(1);
    expect(closes.save).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'org-1', period: '2026-03' }));
    // Nobody pressed anything, so nobody is named.
    expect(closes.save.mock.calls[0][0].closedBy).toBeUndefined();
  });

  it('carries on past an organization it cannot close', async () => {
    const { service, closes, organizations, operations } = createService();
    organizations.find.mockResolvedValue([{ id: 'broken' }, { id: 'org-1' }]);
    operations.monthRecords.mockRejectedValueOnce(new Error('connection reset'));

    await service.closePreviousMonth(new Date('2026-04-06T06:30:00Z'));

    expect(closes.save).toHaveBeenCalledWith(expect.objectContaining({ organizationId: 'org-1' }));
  });

  it('does nothing when switched off', async () => {
    const { service, closes, config } = createService();
    config.get.mockImplementation((key: string, fallback?: unknown) => (key === 'ENABLE_MONTH_CLOSE' ? false : fallback));

    await service.closePreviousMonth(new Date('2026-04-05T06:30:00Z'));

    expect(closes.save).not.toHaveBeenCalled();
  });

  it('counts the fifth on the organization’s calendar', async () => {
    // 23:30 on the 4th in UTC is 07:30 on the 5th in Ulaanbaatar.
    const { service, closes } = createService();

    await service.closePreviousMonth(new Date('2026-04-04T23:30:00Z'));

    expect(closes.save).toHaveBeenCalledWith(expect.objectContaining({ period: '2026-03' }));
  });

    it('knows the month before January is last December', () => {
    expect(previousMonth(new Date('2026-01-07T06:30:00Z'))).toBe('2025-12');
  });
});

describe('the report routes', () => {
  it('pass the month and the caller to the archive', () => {
    const archive = {
      monthlyReport: jest.fn(),
      closeMonth: jest.fn(),
      reopenMonth: jest.fn(),
      listClosed: jest.fn(),
      monthHistory: jest.fn(),
    };
    const controller = new ReportsController(archive as never, {} as never, {} as never);
    const req = { user: manager };

    controller.monthlyReport(req, '2026-06');
    controller.closeMonth(req, { month: '2026-06' });
    controller.reopenMonth(req, '2026-06', { reason: 'Late entries' });
    controller.monthHistory(req, '2026-06');

    expect(archive.monthlyReport).toHaveBeenCalledWith(manager, '2026-06');
    expect(archive.closeMonth).toHaveBeenCalledWith(manager, '2026-06');
    expect(archive.reopenMonth).toHaveBeenCalledWith(manager, '2026-06', 'Late entries');
    expect(archive.monthHistory).toHaveBeenCalledWith(manager, '2026-06');
  });
});

/** The pilot's weekly table: refused for a range it cannot count, counted live otherwise. */
describe('the weekly measurements', () => {
  const empty = {
    projects: [],
    tasks: [],
    workLogs: [],
    timeEntries: [],
    auditRuns: [],
    assessmentResponses: [],
    expenses: [],
    dailyGoals: [],
    weeklyCheckins: [],
    members: [],
  };

  it.each([
    ['a day that does not exist', '2026-02-30', '2026-03-10'],
    ['a month instead of a day', '2026-10', '2026-11'],
    ['an end before the start', '2026-10-20', '2026-10-05'],
    ['more than 26 weeks', '2026-01-05', '2026-12-31'],
  ])('refuses %s without reading the records', async (_case, from, to) => {
    const { service, operations } = createService();

    await expect(service.weeklyMeasurements(manager, from, to)).rejects.toMatchObject({
      response: { errorCode: 'VALIDATION_FAILED' },
    });
    expect(operations.organizationRecords).not.toHaveBeenCalled();
  });

  it('counts the weeks on the organization’s calendar from the live records', async () => {
    const { service, operations, organizations } = createService();
    organizations.findOne.mockResolvedValue({ id: 'org-1', settings: { timeZone: 'Asia/Ulaanbaatar' } });
    operations.organizationRecords.mockResolvedValue(empty);

    const result = await service.weeklyMeasurements(manager, '2026-10-05', '2026-10-18');

    expect(operations.organizationRecords).toHaveBeenCalledWith(manager);
    expect(result.timeZone).toBe('Asia/Ulaanbaatar');
    expect(result.weeks.map((week) => week.from)).toEqual(['2026-10-05', '2026-10-12']);
  });

  it('is reached through its route with the caller and the days', () => {
    const archive = { weeklyMeasurements: jest.fn() };
    const controller = new ReportsController(archive as never, {} as never, {} as never);

    controller.weeklyMeasurements({ user: manager }, '2026-10-05', '2026-10-18');

    expect(archive.weeklyMeasurements).toHaveBeenCalledWith(manager, '2026-10-05', '2026-10-18');
  });
});

/**
 * The workspace settings page has let an administrator choose a time zone and
 * a close day for a long time; nothing read either until now.
 */
describe('the organization’s own clock', () => {
  it('closes on the day the organization chose', async () => {
    const { service, closes, organizations } = createService();
    organizations.find.mockResolvedValue([{ id: 'org-1', settings: { monthCloseDay: 10 } }]);

    await service.closePreviousMonth(new Date('2026-04-05T06:30:00Z'));
    expect(closes.save).not.toHaveBeenCalled();

    await service.closePreviousMonth(new Date('2026-04-10T06:30:00Z'));
    expect(closes.save).toHaveBeenCalledWith(expect.objectContaining({ period: '2026-03' }));
  });

  it('decides which month has ended by the organization’s time zone', async () => {
    // 20:00 on 30 April in New York is already 1 May in Ulaanbaatar.
    const { service, organizations } = createService();
    organizations.findOne.mockResolvedValue({ id: 'org-1', settings: { timezone: 'America/New_York' } });

    await expect(service.closeMonth(manager, '2026-04', new Date('2026-05-01T00:00:00Z'))).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'REPORT_MONTH_NOT_ENDED' }),
    });
  });

  it('falls back rather than failing on a setting that is not one', () => {
    expect(clockFrom({ timezone: 'Mars/Olympus', monthCloseDay: 31 })).toEqual({
      timeZone: 'Asia/Ulaanbaatar',
      closeDay: 5,
    });
    expect(clockFrom({ timezone: 'Europe/London', monthCloseDay: 3 })).toEqual({ timeZone: 'Europe/London', closeDay: 3 });
  });
});
