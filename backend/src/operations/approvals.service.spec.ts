/**
 * Unit test for approvals.service.ts's settings and its daily follow-up: the matrix and the earlier steps as the
 * settings screen reads them, the committee with names (and without people who are gone), the refusal of members
 * who are not this organisation's active people, and the morning job's switch. The rules themselves are
 * approvals.spec.ts's, and requests end to end are the use-case tests'.
 */
import { ApprovalsService } from './approvals.service';
import { DEFAULT_MATRIX, REQUEST_TYPES } from './approvals';

const A = '11111111-1111-4111-8111-00000000000a';
const B = '11111111-1111-4111-8111-00000000000b';
const GONE = '11111111-1111-4111-8111-00000000000c';

const createService = (settings: Record<string, unknown> = {}, remindersOn = true) => {
  const organizations = {
    findOne: jest.fn(async () => ({ id: 'org-1', settings })),
    // setOrganizationSetting writes one key in one statement and answers the row it changed.
    query: jest.fn(async () => [{ id: 'org-1' }]),
  };
  const users = { find: jest.fn(async () => [] as unknown[]), count: jest.fn(async () => 0) };
  const requests = { find: jest.fn(async () => [] as unknown[]), save: jest.fn(async (value: unknown) => value) };
  const config = { get: jest.fn((_key: string, fallback?: unknown) => (remindersOn ? fallback : false)) };
  const none = {} as any;
  const service = new ApprovalsService(
    requests as any,
    users as any,
    none,
    none,
    none,
    organizations as any,
    none,
    none,
    none,
    none,
    config as any,
  );
  return { service, organizations, users, requests };
};

const admin = { id: 'u-admin', organizationId: 'org-1', role: 'admin' };

describe('ApprovalsService settings', () => {
  it('reads the matrix with the defaults filling any type the organisation never set', async () => {
    const { service } = createService({ approvals: { skill: 'organization_admin', promotion: 'somebody-made-up' } });

    const matrix = await service.getMatrix(admin);

    expect(Object.keys(matrix).sort()).toEqual([...REQUEST_TYPES].sort());
    expect(matrix.skill).toBe('organization_admin');
    // An unknown rule is no rule: the default stands.
    expect(matrix.promotion).toBe(DEFAULT_MATRIX.promotion);
    expect(matrix.org_change).toBe(DEFAULT_MATRIX.org_change);
  });

  it('reads no earlier step for a type nobody gave one', async () => {
    const { service } = createService();

    const steps = await service.getSteps(admin);

    expect(Object.values(steps).every((step) => step === null)).toBe(true);
  });

  it('refuses the settings to somebody signed in to no organisation', async () => {
    const { service } = createService();

    await expect(service.getMatrix({ id: 'u1' } as any)).rejects.toMatchObject({ response: { errorCode: 'AUTH_ORGANIZATION_REQUIRED' } });
  });

  describe('the committee', () => {
    it('names its members, marks the deactivated, and leaves out somebody no longer in the organisation', async () => {
      const { service, users } = createService({ committee: { members: [A, GONE, B] } });
      users.find.mockResolvedValue([
        { id: A, firstName: 'Saran', lastName: 'Bold', isActive: true },
        { id: B, firstName: 'Tuya', lastName: null, isActive: false },
      ]);

      const committee = await service.getCommittee(admin);

      expect(committee.members).toEqual([
        { id: A, name: 'Saran Bold', active: true },
        { id: B, name: 'Tuya', active: false },
      ]);
      expect(users.find).toHaveBeenCalledWith(
        expect.objectContaining({ where: [A, GONE, B].map((id) => ({ id, organizationId: 'org-1' })) }),
      );
    });

    it('reads no people at all for an empty committee', async () => {
      const { service, users } = createService();

      await expect(service.getCommittee(admin)).resolves.toEqual({ members: [] });
      expect(users.find).not.toHaveBeenCalled();
    });

    it('refuses a member who is not one of this organisation’s active people, and saves nothing', async () => {
      const { service, users, organizations } = createService();
      users.count.mockResolvedValue(1);

      await expect(service.setCommittee({ members: [A, B] }, admin)).rejects.toMatchObject({ response: { errorCode: 'VALIDATION_FAILED' } });
      expect(organizations.query).not.toHaveBeenCalled();
    });

    it('saves the members once each, dropping anything that is not a person’s id', async () => {
      const { service, users, organizations } = createService();
      users.count.mockResolvedValue(2);

      await service.setCommittee({ members: [A, B, A, 'not-an-id', 7] }, admin);

      expect(organizations.query).toHaveBeenCalledWith(expect.stringContaining('jsonb_set'), [
        ['committee'],
        JSON.stringify({ members: [A, B] }),
        'org-1',
      ]);
    });
  });

  it('saves only the matrix rules it knows', async () => {
    const { service, organizations } = createService();

    const matrix = await service.setMatrix({ skill: 'organization_admin', promotion: 'nobody-real' }, admin);

    expect(matrix.skill).toBe('organization_admin');
    expect(matrix.promotion).toBe(DEFAULT_MATRIX.promotion);
    expect(organizations.query).toHaveBeenCalledWith(expect.any(String), [['approvals'], JSON.stringify(matrix), 'org-1']);
  });
});

describe('ApprovalsService morning follow-up', () => {
  it('does nothing when daily reminders are switched off', async () => {
    const { service, requests } = createService({}, false);

    await service.scheduledFollowUp();

    expect(requests.find).not.toHaveBeenCalled();
  });

  it('logs a failure rather than letting it stop the scheduler', async () => {
    const { service, requests } = createService();
    requests.find.mockRejectedValue(new Error('database gone'));
    const log = jest.spyOn((service as any).logger, 'error').mockImplementation(() => undefined);

    await expect(service.scheduledFollowUp()).resolves.toBeUndefined();

    expect(log).toHaveBeenCalledWith('approval follow-up failed: database gone');
  });
});

describe('ApprovalsService request content', () => {
  it('lists a map draft under the names of the people it moves, with no English words in it', async () => {
    // The subject is stored once and read in both languages: it used to say "2 moves: …".
    const { service, users } = createService();
    users.find.mockResolvedValue([
      { id: A, firstName: 'Saran', lastName: 'Bold' },
      { id: B, firstName: 'Tuul', lastName: '' },
    ]);

    const content = await (service as any).requestContent(
      'org_change',
      { moves: [{ userId: A }, { userId: B }] },
      admin,
      'org-1',
    );

    expect(content.subject).toBe('Saran Bold, Tuul');
    expect(content.targetUserId).toBeNull();
  });

  it('refuses a map draft that moves somebody outside the organisation', async () => {
    const { service, users } = createService();
    users.find.mockResolvedValue([{ id: A, firstName: 'Saran', lastName: 'Bold' }]);

    await expect(
      (service as any).requestContent('org_change', { moves: [{ userId: GONE }] }, admin, 'org-1'),
    ).rejects.toMatchObject({ status: 400 });
  });
});
