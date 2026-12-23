/** Unit test for directives.service.ts: what each step tells the other side, and where that message leads. */
import { DirectivesService } from './directives.service';

const boss = { id: 'boss', organizationId: 'org-1', role: 'organization_admin' };

const createService = () => {
  const notifications = { notify: jest.fn(async () => null) };
  const directives = {
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => ({ id: 'd1', ...value })),
    find: jest.fn(async () => []),
  };
  const none = { find: jest.fn(async () => []) };
  const users = { ...none, findOne: jest.fn(async () => ({ id: 'manager', role: 'manager' })) };
  const service = new DirectivesService(
    directives as never,
    none as never,
    none as never,
    users as never,
    notifications as never,
    { organization: jest.fn(async () => ({ today: '2026-12-23' })) } as never,
    none as never,
    { readings: jest.fn(async () => new Map()) } as never,
  );

  return { service, notifications };
};

describe('DirectivesService', () => {
  it('sends the manager to the home page, where the directive is accepted', async () => {
    const { service, notifications } = createService();

    await service.create({ title: 'Cut stoppages', assigneeId: 'manager' }, boss);

    // The home page is /dashboard. /home is no page: the message opened the public front page.
    expect(notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'manager', titleKey: 'raised.directiveSent', link: '/dashboard' }),
    );
  });
});
