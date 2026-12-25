/** Unit test for checkins.service.ts: the week a day falls in. */
import { CheckinsService, mondayOf } from './checkins.service';

const operator = { id: 'op-1', organizationId: 'org-1' };

const createService = (existing: Record<string, unknown> | null = null, rows: Record<string, unknown>[] = []) => {
  const checkins = {
    create: jest.fn((value: Record<string, unknown>) => ({ ...value })),
    save: jest.fn(async (value: Record<string, unknown>) => value),
    findOne: jest.fn(async () => (existing ? { ...existing } : null)),
    find: jest.fn(async () => rows),
  };
  // op-1 sits in the department mgr-1 manages.
  const users = { find: jest.fn(async () => [{ id: 'op-1', departmentId: 'd1' }, { id: 'op-2', departmentId: 'd1' }]) };
  const departments = { find: jest.fn(async () => [{ id: 'd1', managerId: 'mgr-1' }]) };
  const notifications = { notify: jest.fn(async (request: Record<string, unknown>) => request) };
  return { service: new CheckinsService(checkins as never, users as never, departments as never, notifications as never), checkins, users, notifications };
};

describe('the week a day falls in', () => {
  it('starts on Monday', () => {
    expect(mondayOf('2026-09-28')).toBe('2026-09-28'); // a Monday
    expect(mondayOf('2026-10-02')).toBe('2026-09-28'); // Friday
    expect(mondayOf('2026-10-04')).toBe('2026-09-28'); // Sunday belongs to the week before it
  });

  it('crosses a month and a year', () => {
    expect(mondayOf('2026-01-01')).toBe('2025-12-29');
  });
});

describe('a week that is not a day', () => {
  it('is the caller’s mistake, not a server error', () => {
    for (const day of ['abc', '', '2026-02-31', undefined as unknown as string]) {
      expect(() => mondayOf(day)).toThrow(expect.objectContaining({ status: 400 }));
    }
  });
});

describe('weekly check-ins', () => {
  it('writes a person’s week under the Monday of the day they give', async () => {
    const { service, checkins } = createService();

    await service.saveMine({ week: '2026-10-02', progress: ' Cleared the dock ', plans: 'Label the racking', problems: 'No labels in stock' }, operator);

    expect(checkins.findOne).toHaveBeenCalledWith({ where: { userId: 'op-1', week: '2026-09-28' } });
    expect(checkins.save).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        userId: 'op-1',
        week: '2026-09-28',
        progress: 'Cleared the dock',
        problems: 'No labels in stock',
      }),
    );
  });

  it('updates the same week rather than writing a second', async () => {
    const { service, checkins } = createService({ id: 'c1', userId: 'op-1', week: '2026-09-28', progress: 'Old', plans: 'Keep', problems: '' });

    await service.saveMine({ week: '2026-09-30', progress: 'New' }, operator);

    expect(checkins.create).not.toHaveBeenCalled();
    expect(checkins.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1', progress: 'New', plans: 'Keep' }));
  });

  it('reads the team’s week only within the organization of whoever asks', async () => {
    const { service, checkins } = createService();

    await service.findTeam('2026-10-01', { id: 'mgr-1', organizationId: 'org-1' });

    expect(checkins.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-1', week: '2026-09-28' } }),
    );
  });
});

describe('a feeling in the check-in (PLAN_V2 M12)', () => {
  it('is kept as 1-5 and nothing else', async () => {
    const { service, checkins } = createService();
    await service.saveMine({ week: '2026-10-02', feeling: 4, shareFeeling: true }, operator);
    expect(checkins.save).toHaveBeenCalledWith(expect.objectContaining({ feeling: 4, shareFeeling: true }));
  });

  it('reaches the department manager only when shared, and nobody else', async () => {
    const rows = [
      { userId: 'op-1', feeling: 2, shareFeeling: true },
      { userId: 'op-2', feeling: 5, shareFeeling: false },
    ];
    const manager = await createService(null, rows).service.findTeam('2026-10-01', { id: 'mgr-1', organizationId: 'org-1' });
    expect(manager.map((row) => row.feeling)).toEqual([2, null]);
    const colleague = await createService(null, rows).service.findTeam('2026-10-01', { id: 'other', organizationId: 'org-1' });
    expect(colleague.map((row) => row.feeling)).toEqual([null, null]);
  });

  it('the average needs three answers', async () => {
    const two = await createService(null, [{ feeling: 4 }, { feeling: 2 }]).service.averageFeeling('2026-10-01', operator);
    expect(two.average).toBeNull();
    const three = await createService(null, [{ feeling: 4 }, { feeling: 2 }, { feeling: 3 }]).service.averageFeeling('2026-10-01', operator);
    expect(three.average).toBe(3);
  });
});

describe('reminding the team', () => {
  it('asks only those expected to write who have not, once a day', async () => {
    const { service, users, notifications } = createService(null, [{ userId: 'op-1' }]);
    users.find.mockResolvedValue([
      { id: 'op-1', role: 'user', isActive: true },
      { id: 'op-2', role: 'user', isActive: true },
      { id: 'left', role: 'user', isActive: false },
    ] as never);

    await expect(service.remind('2026-10-02', { id: 'mgr-1', organizationId: 'org-1' })).resolves.toEqual({ week: '2026-09-28', reminded: 1 });

    expect(notifications.notify).toHaveBeenCalledTimes(1);
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'op-2', link: '/weekly', sourceId: expect.stringMatching(/^2026-09-28:\d{4}-\d{2}-\d{2}$/) }),
    );
  });
});
