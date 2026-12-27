/** Unit test for invitations.service.ts: creating an invitation. */
import { Logger } from '@nestjs/common';
import { InvitationsService } from './invitations.service';
import { UserRole } from '../shared/constants';
import { hashInvitationToken } from './invitation-token';

const createService = (organization: Record<string, unknown> | null = null) => {
  const rows: any[] = [];

  const invitations = {
    create: jest.fn((value) => ({ id: `invitation-${rows.length + 1}`, ...value })),
    save: jest.fn(async (value) => {
      if (!rows.includes(value)) rows.push(value);
      return value;
    }),
    find: jest.fn(async ({ where }) =>
      rows.filter(
        (row) => row.organizationId === where.organizationId && !row.acceptedAt && row.expiresAt > new Date(),
      ),
    ),
    findOne: jest.fn(async ({ where }) =>
      rows.find((row) =>
        where.tokenHash
          ? row.tokenHash === where.tokenHash
          : row.id === where.id && row.organizationId === where.organizationId,
      ) ?? null,
    ),
    delete: jest.fn(async (where) => {
      const before = rows.length;
      for (let i = rows.length - 1; i >= 0; i -= 1) {
        const row = rows[i];
        const matchesOrg = !where.organizationId || row.organizationId === where.organizationId;
        const matchesEmail = !where.email || row.email === where.email;
        if (matchesOrg && matchesEmail && !row.acceptedAt) rows.splice(i, 1);
      }
      return { affected: before - rows.length };
    }),
    remove: jest.fn(async (row) => {
      rows.splice(rows.indexOf(row), 1);
      return row;
    }),
  };

  const usersService = {
    findByEmail: jest.fn().mockResolvedValue(null),
    create: jest.fn().mockResolvedValue({ id: 'user-new' }),
  };

  // A mailer that records rather than sends, so a test can say what the
  // invited person would actually have received.
  const sent: Array<Record<string, unknown>> = [];
  const mailer = {
    send: jest.fn(async (mail: Record<string, unknown>) => void sent.push(mail)),
    describe: () => 'test',
  };
  const configService = { get: jest.fn(() => 'https://plant.example.com') };

  const service = new InvitationsService(
    invitations as never,
    usersService as never,
    mailer as never,
    configService as never,
    { findOne: jest.fn(async () => organization) } as never,
  );

  return { service, invitations, usersService, rows, mailer, sent };
};

const owner = { id: 'user-1', organizationId: 'org-1', role: UserRole.ORGANIZATION_ADMIN };

describe('creating an invitation', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  it('returns the raw token exactly once and stores only its hash', async () => {
    const { service, rows } = createService();

    const { token, invitation } = await service.invite('New@Example.com ', UserRole.USER, owner);

    expect(token).toEqual(expect.any(String));
    expect(rows[0].tokenHash).toBe(hashInvitationToken(token));
    // The summary handed back must never carry the token or its hash.
    expect(JSON.stringify(invitation)).not.toContain(token);
    expect(JSON.stringify(invitation)).not.toContain(rows[0].tokenHash);
  });

  it('normalises the address so it can be matched later', async () => {
    const { service, rows } = createService();

    await service.invite('  New@Example.COM ', UserRole.USER, owner);

    expect(rows[0].email).toBe('new@example.com');
  });

  it('refuses to invite somebody who already has an account', async () => {
    const { service, usersService } = createService();
    usersService.findByEmail.mockResolvedValue({ id: 'existing' });

    await expect(service.invite('taken@example.com', UserRole.USER, owner)).rejects.toMatchObject({
      response: { errorCode: 'AUTH_EMAIL_TAKEN' },
    });
  });

  it('refuses a role the inviter could not assign themselves', async () => {
    const { service } = createService();
    const manager = { ...owner, role: UserRole.MANAGER };

    // A manager may add a user, but must not be able to mint an admin.
    await expect(service.invite('x@example.com', UserRole.USER, manager)).resolves.toBeTruthy();
    await expect(service.invite('y@example.com', UserRole.ADMIN, manager)).rejects.toMatchObject({
      response: { errorCode: 'ACCESS_DENIED' },
    });
  });

  it('refuses an inviter with no organization', async () => {
    const { service } = createService();

    await expect(
      service.invite('x@example.com', UserRole.USER, { id: 'u', role: UserRole.ORGANIZATION_ADMIN }),
    ).rejects.toMatchObject({ response: { errorCode: 'AUTH_ORGANIZATION_REQUIRED' } });
  });

  it('replaces a pending invitation rather than leaving two valid tokens', async () => {
    const { service, rows } = createService();

    await service.invite('new@example.com', UserRole.USER, owner);
    await service.invite('new@example.com', UserRole.USER, owner);

    expect(rows).toHaveLength(1);
  });
});

describe('accepting an invitation', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
  });

  afterEach(() => jest.restoreAllMocks());

  const details = { firstName: 'Bat', lastName: 'Erdene', password: 'Password123' };

  it('creates the user inside the inviting organization, not a new one', async () => {
    const { service, usersService } = createService();
    const { token } = await service.invite('new@example.com', UserRole.MANAGER, owner);

    await service.accept(token, details);

    const [payload, organizationId] = usersService.create.mock.calls[0];
    expect(organizationId).toBe('org-1');
    expect(payload.email).toBe('new@example.com');
    expect(payload.role).toBe(UserRole.MANAGER);
  });

  it('fixes the address, so a forwarded link cannot be used under another identity', async () => {
    const { service, usersService } = createService();
    const { token } = await service.invite('invited@example.com', UserRole.USER, owner);

    await service.accept(token, details);

    expect(usersService.create.mock.calls[0][0].email).toBe('invited@example.com');
  });

  it('cannot be used twice', async () => {
    const { service } = createService();
    const { token } = await service.invite('new@example.com', UserRole.USER, owner);

    await service.accept(token, details);

    await expect(service.accept(token, details)).rejects.toMatchObject({
      response: { errorCode: 'INVITATION_USED' },
    });
  });

  it('rejects an expired invitation', async () => {
    const { service, rows } = createService();
    const { token } = await service.invite('new@example.com', UserRole.USER, owner);
    rows[0].expiresAt = new Date(Date.now() - 1000);

    await expect(service.accept(token, details)).rejects.toMatchObject({
      response: { errorCode: 'INVITATION_EXPIRED' },
    });
  });

  it('rejects a token nobody issued', async () => {
    const { service } = createService();

    await expect(service.accept('made-up-token', details)).rejects.toMatchObject({
      response: { errorCode: 'INVITATION_INVALID' },
    });
    await expect(service.accept('', details)).rejects.toMatchObject({
      response: { errorCode: 'INVITATION_INVALID' },
    });
  });

  it('refuses when the address was claimed between invite and accept', async () => {
    const { service, usersService } = createService();
    const { token } = await service.invite('new@example.com', UserRole.USER, owner);
    usersService.findByEmail.mockResolvedValue({ id: 'raced' });

    await expect(service.accept(token, details)).rejects.toMatchObject({
      response: { errorCode: 'AUTH_EMAIL_TAKEN' },
    });
  });
});

describe('previewing an invitation', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'log').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  it('shows only who it is for and what it grants', async () => {
    const { service } = createService();
    const { token } = await service.invite('new@example.com', UserRole.MANAGER, owner);

    const preview = await service.preview(token);

    // A valid token must not become a way to read an organization's data.
    expect(preview).toEqual({
      email: 'new@example.com',
      role: UserRole.MANAGER,
      organizationId: 'org-1',
      firstName: null,
      lastName: null,
    });
  });
});

describe('listing and revoking', () => {
  beforeEach(() => jest.spyOn(Logger.prototype, 'log').mockImplementation());
  afterEach(() => jest.restoreAllMocks());

  it('never includes a token in the pending list', async () => {
    const { service } = createService();
    const { token } = await service.invite('new@example.com', UserRole.USER, owner);

    const pending = await service.findPending(owner);

    expect(pending).toHaveLength(1);
    expect(JSON.stringify(pending)).not.toContain(token);
    expect(JSON.stringify(pending)).not.toContain('tokenHash');
  });

  it('revokes a pending invitation', async () => {
    const { service, rows } = createService();
    const { invitation, token } = await service.invite('new@example.com', UserRole.USER, owner);

    await service.revoke(invitation.id, owner);

    expect(rows).toHaveLength(0);
    await expect(service.preview(token)).rejects.toMatchObject({
      response: { errorCode: 'INVITATION_INVALID' },
    });
  });

  it('will not revoke another organization invitation', async () => {
    const { service } = createService();
    const { invitation } = await service.invite('new@example.com', UserRole.USER, owner);

    await expect(
      service.revoke(invitation.id, { ...owner, organizationId: 'org-2' }),
    ).rejects.toMatchObject({ response: { errorCode: 'RESOURCE_NOT_FOUND' } });
  });
});

/**
 * An invitation nobody receives is a token in a response body, which the
 * inviter then has to paste into a chat window — a new colleague's first
 * experience of the system.
 */
describe('delivering the invitation', () => {
  it('sends the invited address a link that carries the token', async () => {
    const { service, sent } = createService();

    const { token } = await service.invite('new@example.com', UserRole.USER, owner);

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('new@example.com');
    expect(String(sent[0].body)).toContain(`https://plant.example.com/accept-invitation?token=${token}`);
  });

  it('invites in the organization’s language', async () => {
    const { service, sent } = createService({ id: 'org-1', settings: { language: 'mn' } });

    const { token } = await service.invite('new@example.com', UserRole.USER, owner);

    expect(sent[0].subject).toBe('Таныг бүтээмжийн платформд урьж байна');
    expect(String(sent[0].body)).toContain('Урилгыг хүлээн авахын тулд энэ холбоосыг нээнэ үү');
    expect(String(sent[0].body)).toContain(`accept-invitation?token=${token}`);
  });

  it('invites in English when the organization names no language', async () => {
    const { service, sent } = createService({ id: 'org-1', settings: {} });

    await service.invite('new@example.com', UserRole.USER, owner);

    expect(sent[0].subject).toBe('You have been invited to the productivity platform');
  });

  it('issues the invitation even when it cannot be delivered', async () => {
    // It exists and can be reissued; failing the request would leave the
    // inviter believing nothing happened when a seat had been taken.
    const { service, mailer } = createService();
    mailer.send.mockRejectedValue(new Error('smtp is down'));

    await expect(service.invite('new@example.com', UserRole.USER, owner)).resolves.toMatchObject({
      token: expect.any(String),
    });
  });

  it('never writes the token to the log', async () => {
    // The body carries it because that is what an invitation is; a log that
    // carried it would hand a seat to anybody who can read the logs.
    const { service } = createService();
    const logged: string[] = [];
    const spy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation((message: unknown) => void logged.push(String(message)));

    const { token } = await service.invite('new@example.com', UserRole.USER, owner);

    expect(logged.join('\n')).not.toContain(token);
    spy.mockRestore();
  });
});

describe('UC-17 inviting many people from a spreadsheet', () => {
  const rows = [
    { email: 'Bold@Example.com ', role: 'user' },
    { email: 'not-an-email', role: 'user' },
    { email: 'bold@example.com', role: 'user' },
    { email: 'sara@example.com', role: 'pilot' },
    { email: 'boss@example.com', role: 'super_admin' },
    { email: 'taken@example.com', role: 'manager' },
    { email: 'mend@example.com', role: 'Manager' },
  ];

  it('previews row by row and invites nobody on a dry run', async () => {
    const { service, usersService, sent } = createService();
    usersService.findByEmail.mockImplementation(async (email: string) =>
      email === 'taken@example.com' ? { id: 'u9' } : null,
    );

    const result = await service.importMany(rows, owner, true);

    expect(result).toMatchObject({ dryRun: true, total: 7, valid: 2 });
    expect(result.rows.map((row) => row.error ?? row.status)).toEqual([
      'ok',
      'email_invalid',
      'duplicate_in_file',
      'role_invalid',
      'role_not_allowed',
      'email_taken',
      'ok',
    ]);
    expect(result.rows[0]).toMatchObject({ row: 1, email: 'bold@example.com' });
    expect(sent).toHaveLength(0);
  });

  it('invites the good rows and reports the bad ones', async () => {
    const { service, rows: stored, sent } = createService();

    const result = await service.importMany(rows.slice(0, 3), owner);

    expect(result.valid).toBe(1);
    expect(stored.map((row) => row.email)).toEqual(['bold@example.com']);
    expect(sent).toHaveLength(1);
  });

  it('lets a manager import only roles below their own', async () => {
    const { service } = createService();
    const manager = { id: 'm1', organizationId: 'org-1', role: UserRole.MANAGER };

    const result = await service.importMany([{ email: 'x@example.com', role: 'admin' }], manager, true);

    expect(result.rows[0].error).toBe('role_not_allowed');
  });
});
