/** Unit test for users.service.ts: UsersService. */
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { UsersService } from './users.service';
import { UserRole } from '../shared/constants';
import { hashInvitationToken } from '../auth/invitation-token';
import { PASSWORD_RESET_TTL_MS } from '../auth/password-reset-mail';

const user = {
  id: 'user-1',
  email: 'user@example.com',
  password: 'hashed-old-password',
  firstName: 'Demo',
  lastName: 'User',
  role: UserRole.USER,
  isActive: true,
};

describe('UsersService', () => {
  let repository: {
    findOne: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
    createQueryBuilder: jest.Mock;
    find: jest.Mock;
  };
  let query: Record<string, jest.Mock>;
  let service: UsersService;

  beforeEach(() => {
    query = {
      leftJoinAndSelect: jest.fn(() => query),
      where: jest.fn(() => query),
      andWhere: jest.fn(() => query),
      skip: jest.fn(() => query),
      take: jest.fn(() => query),
      orderBy: jest.fn(() => query),
      getCount: jest.fn(async () => 0),
      getMany: jest.fn(async () => []),
    };
    repository = {
      find: jest.fn(),
      findOne: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      create: jest.fn((value) => value),
      createQueryBuilder: jest.fn(() => query),
    };
    service = new UsersService(repository as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('changes a password after validating the current password', async () => {
    repository.findOne.mockResolvedValue({ ...user });
    repository.save.mockImplementation(async (value) => value);
    jest.spyOn(bcrypt, 'compare').mockResolvedValue(true as never);
    jest.spyOn(bcrypt, 'hash').mockResolvedValue('hashed-new-password' as never);

    const result = await service.changePassword('user-1', 'old-password', 'new-password');

    expect(repository.findOne).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      relations: ['organization'],
    });
    expect(bcrypt.compare).toHaveBeenCalledWith('old-password', 'hashed-old-password');
    expect(bcrypt.hash).toHaveBeenCalledWith('new-password', 10);
    expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ password: 'hashed-new-password' }));
    expect(result.password).toBe('hashed-new-password');
  });

  it('rejects password changes for unknown users', async () => {
    repository.findOne.mockResolvedValue(null);

    await expect(service.changePassword('missing-user', 'old-password', 'new-password')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects password changes when the current password is incorrect', async () => {
    repository.findOne.mockResolvedValue({ ...user });
    jest.spyOn(bcrypt, 'compare').mockResolvedValue(false as never);

    // 400 with its own code, not 401: the caller's session is fine, and a 401
    // makes clients try to refresh it.
    await expect(service.changePassword('user-1', 'bad-password', 'new-password')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('stores, finds and burns a reset token', async () => {
    const update = jest.fn().mockResolvedValue({ affected: 1 });
    (repository as any).update = update;
    jest.spyOn(bcrypt, 'hash').mockResolvedValue('hashed-new' as never);
    const expiresAt = new Date();

    await service.setResetToken('user-1', 'hash-1', expiresAt);
    expect(update).toHaveBeenCalledWith('user-1', { resetPasswordToken: 'hash-1', resetPasswordExpires: expiresAt });

    repository.findOne.mockResolvedValue({ ...user });
    await service.findByResetToken('hash-1');
    expect(repository.findOne).toHaveBeenCalledWith({ where: { resetPasswordToken: 'hash-1' } });

    await expect(service.completePasswordReset('user-1', 'hash-1', 'NewPassword1')).resolves.toBe(true);
    expect(update).toHaveBeenLastCalledWith(
      { id: 'user-1', resetPasswordToken: 'hash-1', resetPasswordExpires: expect.anything() },
      // The reset also ends every session signed in with the old password.
      { password: 'hashed-new', resetPasswordToken: null, resetPasswordExpires: null, tokenVersion: expect.any(Function) },
    );

    // Another request already consumed it: nothing matched, so this one loses.
    update.mockResolvedValueOnce({ affected: 0 });
    await expect(service.completePasswordReset('user-1', 'hash-1', 'Other12345')).resolves.toBe(false);
  });

  it('ends every session by bumping the token version in one write', async () => {
    repository.update.mockResolvedValue({ affected: 1 });

    await service.endSessions('user-1');

    expect(repository.update).toHaveBeenCalledWith('user-1', { tokenVersion: expect.any(Function) });
    const bump = repository.update.mock.calls[0][1].tokenVersion as () => string;
    expect(bump()).toBe('token_version + 1');
  });

  it('allows ADMIN users to read users from their own organization', async () => {
    repository.findOne.mockResolvedValue({
      ...user,
      organizationId: 'org-1',
    });

    const result = await service.findOne('user-1', {
      id: 'admin-1',
      role: UserRole.ADMIN,
      organizationId: 'org-1',
    });

    expect(result.id).toBe('user-1');
  });

  it('includes user-management permissions for ADMIN users', () => {
    const permissions = service['getRolePermissions'](UserRole.ADMIN);

    expect(permissions).toContain('users:read');
    expect(permissions).toContain('users:update');
    expect(permissions).toContain('users:delete');
    // Not `users:create`: there is no create endpoint, because an invitation
    // is the only way into an organization. Issuing one is the capability.
    expect(permissions).not.toContain('users:create');
    expect(permissions).toContain('invitations:create');
  });

  describe('editing a member', () => {
    const admin = { id: 'admin-1', role: UserRole.ORGANIZATION_ADMIN, organizationId: 'org-1' };

    beforeEach(() => {
      repository.save.mockImplementation(async (value) => value);
    });

    it('changes the details it is given', async () => {
      repository.findOne.mockResolvedValue({ ...user, organizationId: 'org-1' });

      const result = await service.update('user-1', { firstName: 'Bat', position: 'Engineer' }, admin);

      expect(result.firstName).toBe('Bat');
      expect(result.position).toBe('Engineer');
    });

    it('ignores a role smuggled past the validation pipe', async () => {
      // The DTO has no role field, so the pipe rejects one over HTTP. This is
      // the second lock, for the internal callers no pipe runs in front of.
      repository.findOne.mockResolvedValue({ ...user, organizationId: 'org-1' });

      const result = await service.update(
        'user-1',
        {
          firstName: 'Bat',
          role: UserRole.SUPER_ADMIN,
          organizationId: 'other-org',
          isActive: false,
        } as never,
        admin,
      );

      expect(result.role).toBe(UserRole.USER);
      expect(result.organizationId).toBe('org-1');
      expect(result.isActive).toBe(true);
    });

    it('does not let a profile edit set a password', async () => {
      repository.findOne.mockResolvedValue({ ...user });
      const hash = jest.spyOn(bcrypt, 'hash');

      const result = await service.updateProfile('user-1', { password: 'Whatever1' } as never);

      expect(result.password).toBe('hashed-old-password');
      expect(hash).not.toHaveBeenCalled();
    });

    it('remembers the language somebody reads in, and forgets it on request', async () => {
      repository.findOne.mockResolvedValue({ ...user });
      const chosen = await service.updateProfile('user-1', { language: 'en' });
      expect(chosen.language).toBe('en');

      repository.findOne.mockResolvedValue({ ...user, language: 'en' });
      const forgotten = await service.updateProfile('user-1', { language: '' });
      // Empty, so the organization's language applies again.
      expect(forgotten.language).toBeNull();
    });
  });

  describe('changing a role', () => {
    const orgAdmin = { id: 'admin-1', role: UserRole.ORGANIZATION_ADMIN, organizationId: 'org-1' };

    beforeEach(() => {
      repository.save.mockImplementation(async (value) => value);
    });

    it('promotes a member to a role below the caller', async () => {
      repository.findOne.mockResolvedValue({ ...user, organizationId: 'org-1' });

      const result = await service.changeRole('user-1', UserRole.MANAGER, orgAdmin);

      expect(result.role).toBe(UserRole.MANAGER);
    });

    it('refuses to change the role of the caller themselves', async () => {
      repository.findOne.mockResolvedValue({ ...user, id: 'admin-1', organizationId: 'org-1' });

      await expect(service.changeRole('admin-1', UserRole.SUPER_ADMIN, orgAdmin)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('refuses to grant a role above the caller', async () => {
      repository.findOne.mockResolvedValue({ ...user, organizationId: 'org-1' });

      await expect(service.changeRole('user-1', UserRole.SUPER_ADMIN, orgAdmin)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('refuses to demote somebody at the same level as the caller', async () => {
      // Not being able to promote past yourself is worth nothing if you can
      // demote the person beside you instead.
      repository.findOne.mockResolvedValue({
        ...user,
        id: 'peer-1',
        role: UserRole.ORGANIZATION_ADMIN,
        organizationId: 'org-1',
      });

      await expect(service.changeRole('peer-1', UserRole.USER, orgAdmin)).rejects.toBeInstanceOf(ForbiddenException);
      expect(repository.save).not.toHaveBeenCalled();
    });
  });

  /*
   * Mail is not set up on the pilot server, so a forgotten password could only
   * be reset by an administrator handing over the link the mail would carry.
   */
  describe('a reset link an administrator hands over', () => {
    const orgAdmin = { id: 'admin-1', role: UserRole.ORGANIZATION_ADMIN, organizationId: 'org-1' };

    it('stores only the hash of a one-hour token and returns the token once', async () => {
      repository.findOne.mockResolvedValue({ ...user, organizationId: 'org-1' });
      const before = Date.now();

      const { token, expiresAt } = await service.issuePasswordResetLink('user-1', orgAdmin);

      const [id, stored] = repository.update.mock.calls[0];
      expect(id).toBe('user-1');
      expect(stored.resetPasswordToken).toBe(hashInvitationToken(token));
      expect(stored.resetPasswordToken).not.toBe(token);
      expect(expiresAt.getTime() - before).toBeGreaterThanOrEqual(PASSWORD_RESET_TTL_MS - 1000);
      expect(expiresAt.getTime() - before).toBeLessThanOrEqual(PASSWORD_RESET_TTL_MS + 1000);
    });

    it('gives the link the reset mail would carry, on the configured public address', async () => {
      const configured = new UsersService(repository as any, { get: () => 'https://pilot.example.com/' } as any);
      repository.findOne.mockResolvedValue({ ...user, organizationId: 'org-1' });

      const { token, link } = await configured.issuePasswordResetLink('user-1', orgAdmin);

      expect(link).toBe(`https://pilot.example.com/reset-password/${token}`);
    });

    it('gives no link when no public address is configured', async () => {
      repository.findOne.mockResolvedValue({ ...user, organizationId: 'org-1' });

      expect((await service.issuePasswordResetLink('user-1', orgAdmin)).link).toBeNull();
    });

    it('gives a different token every time', async () => {
      repository.findOne.mockResolvedValue({ ...user, organizationId: 'org-1' });

      const first = await service.issuePasswordResetLink('user-1', orgAdmin);
      const second = await service.issuePasswordResetLink('user-1', orgAdmin);

      expect(first.token).not.toBe(second.token);
    });

    it.each([
      ['the caller themselves', { ...user, id: 'admin-1', role: UserRole.ORGANIZATION_ADMIN, organizationId: 'org-1' }, 'VALIDATION_FAILED'],
      ['somebody at the caller’s level', { ...user, id: 'peer-1', role: UserRole.ORGANIZATION_ADMIN, organizationId: 'org-1' }, 'ACCESS_DENIED'],
      ['an account that is not active', { ...user, isActive: false, organizationId: 'org-1' }, 'AUTH_ACCOUNT_INACTIVE'],
    ])('refuses %s', async (_case, target, errorCode) => {
      repository.findOne.mockResolvedValue(target);

      await expect(service.issuePasswordResetLink(target.id, orgAdmin)).rejects.toMatchObject({
        response: { errorCode },
      });
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('refuses a member of another organization', async () => {
      repository.findOne.mockResolvedValue({ ...user, organizationId: 'org-2' });

      await expect(service.issuePasswordResetLink('user-1', orgAdmin)).rejects.toBeInstanceOf(ForbiddenException);
      expect(repository.update).not.toHaveBeenCalled();
    });
  });

  describe('listing members', () => {
    it('gives the directory names and places, and no contact details', async () => {
      repository.find.mockResolvedValue([
        { id: 'u1', firstName: 'Bat', lastName: 'Erdene', email: 'bat@example.com', phone: '9900', password: 'hash', position: 'Operator', role: 'user', isActive: true, departmentId: 'd1' },
      ]);

      const people = await service.directory('org-1');

      expect(repository.find).toHaveBeenCalledWith(expect.objectContaining({ where: { organizationId: 'org-1', isActive: true } }));
      expect(people).toEqual([
        { id: 'u1', firstName: 'Bat', lastName: 'Erdene', position: 'Operator', departmentId: 'd1', role: 'user', isActive: true },
      ]);
    });

    it('gives nobody outside an organization a directory', async () => {
      expect(await service.directory(undefined)).toEqual([]);
    });

    it('searches case-insensitively and pages within bounds', async () => {
      await service.findAll({ page: 2, limit: 5, search: 'bat' }, 'org-1', UserRole.ORGANIZATION_ADMIN);

      expect(query.andWhere).toHaveBeenCalledWith(expect.stringContaining('ILIKE'), { search: '%bat%' });
      expect(query.skip).toHaveBeenCalledWith(5);
      expect(query.take).toHaveBeenCalledWith(5);
    });

    it('falls back to a first page when the caller passes nothing', async () => {
      await service.findAll({}, 'org-1', UserRole.ORGANIZATION_ADMIN);

      expect(query.skip).toHaveBeenCalledWith(0);
      expect(query.take).toHaveBeenCalledWith(20);
    });

    it('keeps an organization admin inside their own organization', async () => {
      await service.findAll({}, 'org-1', UserRole.ORGANIZATION_ADMIN);

      expect(query.andWhere).toHaveBeenCalledWith('user.organizationId = :organizationId', {
        organizationId: 'org-1',
      });
    });
  });

  describe('looking an email up', () => {
    // Stored emails are lowercased (User.normalizeEmail), so a lookup must be too.
    it('finds the account whatever the casing typed', async () => {
      repository.findOne.mockResolvedValue({ ...user });

      await service.findByEmail('  User@Example.COM ');

      expect(repository.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { email: 'user@example.com' } }));
    });

    it('treats a differently cased address as already taken on create', async () => {
      repository.findOne.mockResolvedValue({ ...user });

      await expect(service.create({ ...user, email: 'USER@example.com' } as never)).rejects.toBeInstanceOf(ConflictException);
      expect(repository.findOne).toHaveBeenCalledWith({ where: { email: 'user@example.com' }, withDeleted: true });
    });
  });

  describe('an address a removed account still holds', () => {
    const removed = { ...user, id: 'old-1', organizationId: 'org-1', isActive: false, deletedAt: new Date(), tokenVersion: 3 };
    const again = { email: 'user@example.com', password: 'Password123', firstName: 'Bat', lastName: 'Dorj', role: UserRole.MANAGER };

    beforeEach(() => {
      repository.findOne.mockResolvedValue({ ...removed });
      repository.save.mockImplementation(async (value) => value);
    });

    it('brings the same person back when their own organization takes them on again', async () => {
      const back = await service.create(again as never, 'org-1');

      expect(back).toMatchObject({ id: 'old-1', isActive: true, deletedAt: null, role: UserRole.MANAGER, tokenVersion: 4 });
      expect(back.password).not.toBe(again.password);
    });

    it('makes a new account in another organization, which learns nothing of the old one', async () => {
      const made = await service.create(again as never, 'org-2');

      expect(repository.update).toHaveBeenCalledWith('old-1', { email: 'removed-old-1@removed.invalid' });
      expect(made).toMatchObject({ organizationId: 'org-2', email: 'user@example.com' });
      expect(made).not.toHaveProperty('id');
    });

    it('lets a member change their address to it', async () => {
      repository.findOne.mockImplementation(async ({ where }: any) => (where.id ? { ...user, password: await bcrypt.hash('Password123', 4), email: 'before@example.com' } : { ...removed }));

      const result = await service.changeEmail(user.id, 'Password123', 'user@example.com');

      expect(result.email).toBe('user@example.com');
      expect(repository.update).toHaveBeenCalledWith('old-1', expect.anything());
    });
  });

  describe('acting on a member above the caller', () => {
    // An admin who could edit the organization_admin's email could then take
    // the account over through forgot-password; the same rank rule as a role change applies.
    const admin = { id: 'admin-1', role: UserRole.ADMIN, organizationId: 'org-1' };
    const owner = { ...user, id: 'owner-1', role: UserRole.ORGANIZATION_ADMIN, organizationId: 'org-1' };

    beforeEach(() => {
      repository.findOne.mockResolvedValue({ ...owner });
      repository.save.mockImplementation(async (value) => value);
    });

    it.each([
      ['edit', () => service.update('owner-1', { email: 'mine@example.com' }, admin)],
      ['remove', () => service.remove('owner-1', admin)],
      ['deactivate', () => service.deactivate('owner-1', admin)],
      ['activate', () => service.activate('owner-1', admin)],
    ])('refuses to %s them', async (_action, act) => {
      await expect(act()).rejects.toMatchObject({ response: { errorCode: 'ACCESS_DENIED' } });
      expect(repository.save).not.toHaveBeenCalled();
    });

    it('still lets them edit their own record', async () => {
      repository.findOne.mockResolvedValue({ ...user, id: 'admin-1', role: UserRole.ADMIN, organizationId: 'org-1' });

      const result = await service.update('admin-1', { firstName: 'Bold' }, admin);

      expect(result.firstName).toBe('Bold');
    });
  });

  describe('bringing a removed member back', () => {
    const admin = { id: 'admin-1', role: UserRole.ORGANIZATION_ADMIN, organizationId: 'org-1' };

    it('finds the soft-deleted row and clears the delete mark', async () => {
      repository.findOne.mockResolvedValue({
        ...user,
        organizationId: 'org-1',
        isActive: false,
        deletedAt: new Date(),
      });
      repository.save.mockImplementation(async (value) => value);

      const result = await service.activate('user-1', admin);

      expect(repository.findOne).toHaveBeenCalledWith(expect.objectContaining({ withDeleted: true }));
      expect(result.isActive).toBe(true);
      expect(result.deletedAt).toBeNull();
    });
  });

  describe('permissions', () => {
    it('describes every role in the enum', () => {
      Object.values(UserRole).forEach((role) => {
        expect(service['getRolePermissions'](role).length).toBeGreaterThan(0);
      });
    });

    it('nests the roles, so a manager can do what a user can', () => {
      const forUser = service['getRolePermissions'](UserRole.USER);
      const forManager = service['getRolePermissions'](UserRole.MANAGER);

      forUser.forEach((permission) => expect(forManager).toContain(permission));
      expect(forManager).toContain('projects:create');
      expect(service['getRolePermissions'](UserRole.VIEWER)).not.toContain('tasks:update');
    });

    it('names modules this system actually has', () => {
      const all = Object.values(UserRole).flatMap((role) => service['getRolePermissions'](role));

      // Questionnaires and responses were removed; expenses still live under
      // the operations module, so they stay.
      expect(all).not.toContain('questionnaires:read');
      expect(all).not.toContain('responses:read');
      expect(all).toContain('expenses:read');
      expect(all).toContain('zones:read');
    });
  });
});
