/** Unit test for daily-reminder.service.ts: what each person is reminded of. */
import { DailyReminderService, dayIn, digestsFor, hourIn, teamDigestFor } from './daily-reminder.service';

const task = (over: Record<string, unknown>) =>
  ({ id: Math.random().toString(36).slice(2), title: 'Work', status: 'todo', organizationId: 'org-1', ...over }) as never;

const createService = (config: Record<string, unknown> = {}) => {
  const tasks = { find: jest.fn().mockResolvedValue([]) };
  const notifications = { notify: jest.fn(async (request) => ({ id: 'n', createdAt: new Date(), ...request })) };
  const configService = { get: jest.fn((key: string, fallback?: unknown) => (key in config ? config[key] : fallback)) };
  const organizations = {
    find: jest.fn().mockResolvedValue([{ id: 'org-1', settings: {} }]),
  };
  // findBy: the people a digest goes to, for the language each chose.
  const users = { find: jest.fn().mockResolvedValue([]), findBy: jest.fn().mockResolvedValue([]) };
  const service = new DailyReminderService(
    tasks as never,
    organizations as never,
    users as never,
    notifications as never,
    configService as never,
  );

  return { service, tasks, notifications, organizations, users };
};

// 08:15 in Ulaanbaatar, which is UTC+8.
const eightFifteen = new Date('2026-09-25T00:15:00Z');

describe('what each person is reminded of', () => {
  it('is their work due today and their work already late', () => {
    const [digest] = digestsFor(
      [
        task({ id: 'today', assigneeId: 'u1', dueDate: '2026-09-25' }),
        task({ id: 'late', assigneeId: 'u1', dueDate: '2026-09-20', status: 'in_progress' }),
        task({ id: 'tomorrow', assigneeId: 'u1', dueDate: '2026-09-26' }),
      ],
      '2026-09-25',
    );

    expect(digest.dueToday.map((t: { id: string }) => t.id)).toEqual(['today']);
    expect(digest.overdue.map((t: { id: string }) => t.id)).toEqual(['late']);
  });

  it('leaves out the backlog, finished work and work nobody was given', () => {
    const digests = digestsFor(
      [
        task({ assigneeId: 'u1', dueDate: '2026-09-01', status: 'backlog' }),
        task({ assigneeId: 'u1', dueDate: '2026-09-01', status: 'done' }),
        task({ dueDate: '2026-09-01' }),
      ],
      '2026-09-25',
    );

    expect(digests).toEqual([]);
  });

  it('puts the most late first', () => {
    const [digest] = digestsFor(
      [
        task({ id: 'recent', assigneeId: 'u1', dueDate: '2026-09-24' }),
        task({ id: 'oldest', assigneeId: 'u1', dueDate: '2026-08-01' }),
      ],
      '2026-09-25',
    );

    expect(digest.overdue.map((t: { id: string }) => t.id)).toEqual(['oldest', 'recent']);
  });
});

describe('the organization’s clock', () => {
  it('is not the server’s', () => {
    // A container on UTC would otherwise remind Ulaanbaatar in the afternoon.
    expect(dayIn('Asia/Ulaanbaatar', new Date('2026-09-24T23:30:00Z'))).toBe('2026-09-25');
    expect(hourIn('Asia/Ulaanbaatar', new Date('2026-09-24T23:30:00Z'))).toBe(7);
  });
});

describe('the morning reminder', () => {
  it('reaches each person once, with the day as its source', async () => {
    const { service, tasks, notifications } = createService();
    tasks.find.mockResolvedValue([
      task({ assigneeId: 'u1', dueDate: '2026-09-25', title: 'Label the racking' }),
      task({ assigneeId: 'u2', dueDate: '2026-09-10', title: 'Clear the aisle' }),
    ]);

    await service.remind(eightFifteen);

    expect(notifications.notify).toHaveBeenCalledTimes(2);
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        titleKey: 'raised.dailyDigest',
        titleParams: { dueToday: 1, overdue: 0 },
        bodyKey: 'raised.dailyDigestBody',
        bodyParams: { overdue: '-', dueToday: '- Label the racking (2026-09-25)' },
        sourceType: 'daily_digest',
        sourceId: '2026-09-25',
      }),
    );
  });

  it('counts only the reminders it made, not the ones people already had', async () => {
    // The job runs hourly until noon; the second run finds today's reminder
    // already delivered and must not report it as sent again.
    const { service, tasks, notifications } = createService();
    tasks.find.mockResolvedValue([task({ assigneeId: 'u1', dueDate: '2026-09-25' })]);
    notifications.notify.mockResolvedValueOnce({ id: 'old', createdAt: new Date('2026-09-25T00:00:05Z') } as never);

    await expect(service.remind(new Date('2026-09-25T01:15:00Z'))).resolves.toBe(0);
  });

  it('names the tasks, and says how many more rather than listing them all', async () => {
    const { service, tasks, notifications } = createService();
    tasks.find.mockResolvedValue(
      Array.from({ length: 7 }, (_, index) => task({ assigneeId: 'u1', dueDate: '2026-09-25', title: `Task ${index}` })),
    );

    await service.remind(eightFifteen);

    const body = notifications.notify.mock.calls[0][0].body as string;
    expect(body.split('\n')).toHaveLength(6);
    expect(body).toContain('and 2 more');
  });

  it('waits for the configured hour in the organization’s time zone', async () => {
    const { service, tasks } = createService();

    await service.remind(new Date('2026-09-24T22:30:00Z')); // 06:30 in Ulaanbaatar

    expect(tasks.find).not.toHaveBeenCalled();
  });

  it('does not remind anybody of the day’s work in the evening', async () => {
    // A server that was down all morning skips the day rather than sending it at supper.
    const { service, tasks } = createService();

    await service.remind(new Date('2026-09-25T10:00:00Z')); // 18:00 in Ulaanbaatar

    expect(tasks.find).not.toHaveBeenCalled();
  });

  it('does nothing when switched off', async () => {
    const { service, tasks } = createService({ ENABLE_DAILY_REMINDERS: false });

    await service.remind(eightFifteen);

    expect(tasks.find).not.toHaveBeenCalled();
  });
});

describe('each organization in its own morning', () => {
  it('reminds an organization when its own clock says it is morning', async () => {
    // 08:15 in Ulaanbaatar is 00:15 in London: one is reminded, one is not.
    const { service, tasks, organizations, notifications } = createService();
    organizations.find.mockResolvedValue([
      { id: 'org-1', settings: {} },
      { id: 'org-london', settings: { timezone: 'Europe/London' } },
    ]);
    tasks.find.mockResolvedValue([
      task({ organizationId: 'org-1', assigneeId: 'u1', dueDate: '2026-09-25' }),
      task({ organizationId: 'org-london', assigneeId: 'u9', dueDate: '2026-09-24' }),
    ]);

    await service.remind(eightFifteen);

    expect(tasks.find.mock.calls[0][0].where.organizationId).toBeDefined();
    expect(notifications.notify).toHaveBeenCalledTimes(1);
    expect(notifications.notify).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1' }));
  });
});

describe('the manager’s morning', () => {
  it('counts the team’s late work and the due work nobody has', () => {
    const team = teamDigestFor(
      [
        task({ id: 'late', assigneeId: 'u1', dueDate: '2026-09-20' }),
        task({ id: 'orphan', dueDate: '2026-09-25' }),
        task({ id: 'fine', assigneeId: 'u1', dueDate: '2026-09-25' }),
        task({ id: 'later', dueDate: '2026-10-01' }),
        task({ id: 'backlog', dueDate: '2026-09-01', status: 'backlog' }),
      ],
      '2026-09-25',
    );

    expect(team.late.map((t: { id: string }) => t.id)).toEqual(['late']);
    expect(team.unassigned.map((t: { id: string }) => t.id)).toEqual(['orphan']);
  });

  it('reaches the people who run the work, pointing at the board', async () => {
    const { service, tasks, users, notifications } = createService();
    tasks.find.mockResolvedValue([
      task({ organizationId: 'org-1', assigneeId: 'u1', dueDate: '2026-09-20' }),
      task({ organizationId: 'org-1', dueDate: '2026-09-25', title: 'Sweep the dock' }),
    ]);
    users.find.mockResolvedValue([{ id: 'boss' }]);

    await service.remind(eightFifteen);

    expect(users.find.mock.calls[0][0].where.organizationId).toBe('org-1');
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'boss',
        titleKey: 'raised.teamDigest',
        titleParams: { late: 1, unassigned: 1 },
        bodyKey: 'raised.teamDigestBody',
        bodyParams: { unassigned: '- Sweep the dock (2026-09-25)', late: expect.stringContaining('(2026-09-20)') },
        link: '/progress',
        sourceType: 'team_digest',
        sourceId: '2026-09-25',
      }),
    );
    expect(notifications.notify.mock.calls.find(([n]) => n.userId === 'boss')[0].body).toContain('Sweep the dock (2026-09-25) - nobody on it');
  });

  it('says nothing to a manager whose team has nothing late or unowned', async () => {
    const { service, tasks, users } = createService();
    tasks.find.mockResolvedValue([task({ organizationId: 'org-1', assigneeId: 'u1', dueDate: '2026-09-25' })]);

    await service.remind(eightFifteen);

    expect(users.find).not.toHaveBeenCalled();
  });
});

describe('the digest in the reader\'s language', () => {
  // A task the server raised keeps its title as a key; its stored sentence is English.
  const followUp = (over: Record<string, unknown>) =>
    task({
      title: '5S follow-up: A02',
      titleKey: 'raised.auditFollowUp',
      titleParams: { place: 'A02' },
      ...over,
    });

  it('names raised tasks in the organization\'s language', async () => {
    const { service, tasks, organizations, notifications } = createService();
    organizations.find.mockResolvedValue([{ id: 'org-1', settings: { language: 'mn-MN' } }]);
    tasks.find.mockResolvedValue([followUp({ assigneeId: 'u1', dueDate: '2026-09-20' })]);

    await service.remind(eightFifteen);

    const digest = notifications.notify.mock.calls.find(([n]) => n.userId === 'u1')[0];
    expect(digest.bodyParams.overdue).toBe('- 5S залруулах ажил: A02 (2026-09-20)');
    expect(digest.body).not.toContain('5S follow-up');
  });

  it('follows a person\'s own language over the organization\'s', async () => {
    const { service, tasks, organizations, users, notifications } = createService();
    organizations.find.mockResolvedValue([{ id: 'org-1', settings: { language: 'mn-MN' } }]);
    users.findBy.mockResolvedValue([{ id: 'u1', language: 'en' }]);
    tasks.find.mockResolvedValue([followUp({ assigneeId: 'u1', dueDate: '2026-09-20' })]);

    await service.remind(eightFifteen);

    const digest = notifications.notify.mock.calls.find(([n]) => n.userId === 'u1')[0];
    expect(digest.bodyParams.overdue).toBe('- 5S follow-up: A02 (2026-09-20)');
  });
});
