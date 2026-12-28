/** Unit test for auth.service.ts: AuthService. */
import { ConflictException, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { UsersService } from '../users/users.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { UserRole } from '../shared/constants';

const mockUser = {
  id: 'user-1',
  email: 'admin@example.com',
  firstName: 'Org',
  lastName: 'Admin',
  fullName: 'Org Admin',
  role: UserRole.ADMIN,
  organizationId: 'org-1',
  organization: { id: 'org-1', name: 'Demo Org' },
  profileImageUrl: undefined,
  phone: undefined,
  isActive: true,
  createdAt: new Date('2026-06-01T00:00:00.000Z'),
  updatedAt: new Date('2026-06-01T00:00:00.000Z'),
} as any;

describe('AuthService', () => {
  let usersService: jest.Mocked<Partial<UsersService>>;
  let organizationsService: jest.Mocked<Partial<OrganizationsService>>;
  let jwtService: jest.Mocked<Partial<JwtService>>;
  let configService: Partial<ConfigService>;
  let service: AuthService;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    usersService = {
      validateUser: jest.fn(),
      findByEmail: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      changePassword: jest.fn(),
      endSessions: jest.fn(),
      endSession: jest.fn(),
      forgetPhones: jest.fn(),
    };
    organizationsService = {
      create: jest.fn(),
    };
    jwtService = {
      sign: jest.fn().mockReturnValueOnce('access-token').mockReturnValueOnce('refresh-token'),
      verify: jest.fn(),
    };
    configService = {
      get: jest.fn((key: string, defaultValue?: string) => {
        const values: Record<string, string> = {
          JWT_SECRET: 'jwt-secret',
          JWT_REFRESH_SECRET: 'refresh-secret',
          JWT_EXPIRES_IN: '15m',
          JWT_REFRESH_EXPIRES_IN: '14d',
        };
        return values[key] || defaultValue;
      }) as any,
    };
    service = new AuthService(
      usersService as unknown as UsersService,
      organizationsService as unknown as OrganizationsService,
      jwtService as unknown as JwtService,
      configService as unknown as ConfigService,
      { send: jest.fn(), describe: jest.fn() },
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('logs in with UsersService validation and returns backend token contract', async () => {
    usersService.validateUser.mockResolvedValue(mockUser);

    const response = await service.login({
      email: 'admin@example.com',
      password: 'Password123',
    });

    expect(usersService.validateUser).toHaveBeenCalledWith('admin@example.com', 'Password123');
    expect(response.access_token).toBe('access-token');
    expect(response.refresh_token).toBe('refresh-token');
    expect(response.user).toMatchObject({
      id: 'user-1',
      role: UserRole.ADMIN,
      organizationId: 'org-1',
    });
  });

  it('rejects invalid login credentials', async () => {
    usersService.validateUser.mockResolvedValue(null);

    await expect(
      service.login({
        email: 'admin@example.com',
        password: 'wrong-password',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('creates organization and first admin user during registration', async () => {
    usersService.findByEmail.mockResolvedValue(null);
    organizationsService.create.mockResolvedValue({ id: 'org-1', name: 'Demo Org' } as any);
    usersService.create.mockResolvedValue(mockUser);

    const response = await service.register({
      firstName: 'Org',
      lastName: 'Admin',
      email: 'admin@example.com',
      password: 'Password123',
      organizationName: 'Demo Org',
    });

    expect(organizationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Demo Org',
        contactEmail: 'admin@example.com',
      }),
      undefined,
    );
    expect(usersService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: 'Org',
        lastName: 'Admin',
        role: UserRole.ORGANIZATION_ADMIN,
      }),
      'org-1',
      undefined,
    );
    expect(response.user.organizationId).toBe('org-1');
  });

  it('rejects registration for an existing email', async () => {
    usersService.findByEmail.mockResolvedValue(mockUser);

    await expect(
      service.register({
        firstName: 'Org',
        lastName: 'Admin',
        email: 'admin@example.com',
        password: 'Password123',
        organizationName: 'Demo Org',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('refreshes tokens with refresh secret and active user lookup', async () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1' });
    usersService.findById.mockResolvedValue(mockUser);

    const response = await service.refreshToken('refresh-token-input');

    expect(jwtService.verify).toHaveBeenCalledWith('refresh-token-input', {
      secret: 'refresh-secret',
    });
    expect(usersService.findById).toHaveBeenCalledWith('user-1');
    expect(response.access_token).toBe('access-token');
    expect(response.user).toMatchObject({
      id: 'user-1',
      organizationId: 'org-1',
    });
  });

  it('uses validated config values when signing access and refresh tokens', async () => {
    usersService.validateUser.mockResolvedValue(mockUser);

    const response = await service.login({
      email: 'admin@example.com',
      password: 'Password123',
    });

    expect(jwtService.sign).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ sub: 'user-1' }),
      expect.objectContaining({ expiresIn: '15m' }),
    );
    expect(jwtService.sign).toHaveBeenNthCalledWith(
      2,
      { sub: 'user-1', ver: 0, sid: expect.any(String) },
      expect.objectContaining({ secret: 'refresh-secret', expiresIn: '14d' }),
    );
    expect(response.expires_in).toBe(900);
  });

  it('delegates password changes to UsersService changePassword', async () => {
    usersService.changePassword.mockResolvedValue(mockUser);

    const response = await service.changePassword('user-1', 'old-password', 'new-password');

    expect(usersService.changePassword).toHaveBeenCalledWith('user-1', 'old-password', 'new-password');
    expect(usersService.update).not.toHaveBeenCalled();
    // A new session for the device that changed it: every other one ended.
    expect(response).toMatchObject({ message: 'Password changed successfully', access_token: expect.any(String) });
  });

  it('refuses a refresh token issued before the last password change', async () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1', ver: 1 });
    usersService.findById.mockResolvedValue({ ...mockUser, tokenVersion: 2 });

    await expect(service.refreshToken('old-refresh')).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'AUTH_SESSION_EXPIRED' }),
    });
  });

  it('does not call a session expired because the database did not answer', async () => {
    // Clients sign a person out on AUTH_SESSION_EXPIRED: one dropped database connection signed out everybody whose
    // hour happened to be up. A server error is waited out instead.
    jwtService.verify.mockReturnValue({ sub: 'user-1' });
    usersService.findById.mockRejectedValue(new Error('Connection terminated unexpectedly'));

    await expect(service.refreshToken('good-refresh')).rejects.toThrow('Connection terminated unexpectedly');
  });

  it('refuses a refresh token that does not verify', async () => {
    jwtService.verify.mockImplementation(() => {
      throw new Error('jwt expired');
    });

    await expect(service.refreshToken('expired-refresh')).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'AUTH_SESSION_EXPIRED' }),
    });
  });

  it('takes a token from before versions existed while the account is on the first', async () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1' });
    usersService.findById.mockResolvedValue({ ...mockUser, tokenVersion: 0 });

    await expect(service.refreshToken('legacy-refresh')).resolves.toMatchObject({ access_token: expect.any(String) });
  });
  it('ends only the session that signs out, until its last token would have run out', async () => {
    const before = Math.floor(Date.now() / 1000) + 14 * 24 * 60 * 60;
    await expect(service.logout('user-1', 'phone')).resolves.toEqual({ message: 'Logged out successfully' });
    const [userId, sessionId, until] = usersService.endSession.mock.calls[0];
    expect([userId, sessionId]).toEqual(['user-1', 'phone']);
    expect(until).toBeGreaterThanOrEqual(before);
    expect(usersService.endSessions).not.toHaveBeenCalled();
  });

  it('keeps the session id when tokens are renewed, and refuses one that was signed out', async () => {
    jwtService.verify.mockReturnValue({ sub: 'user-1', ver: 0, sid: 'phone' });
    usersService.findById.mockResolvedValue({ ...mockUser, endedSessions: { laptop: 9e9 } });
    await service.refreshToken('token');
    expect(jwtService.sign.mock.calls.map(([payload]) => (payload as { sid: string }).sid)).toEqual(['phone', 'phone']);

    usersService.findById.mockResolvedValue({ ...mockUser, endedSessions: { phone: 9e9 } });
    await expect(service.refreshToken('token')).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('signs out the other devices, stops their notices and goes on with a new session', async () => {
    usersService.findById.mockResolvedValue({ ...mockUser, tokenVersion: 1 });
    await expect(service.logoutOthers('user-1')).resolves.toMatchObject({ access_token: 'access-token' });
    expect(usersService.endSessions).toHaveBeenCalledWith('user-1');
    expect(usersService.forgetPhones).toHaveBeenCalledWith('user-1');
  });

  it('still answers success on logout when the account is gone or the write fails', async () => {
    usersService.endSession.mockRejectedValue(new Error('db down'));
    await expect(service.logout('user-1', 'phone')).resolves.toEqual({ message: 'Logged out successfully' });

    usersService.endSession.mockClear();
    await expect(service.logout(undefined as unknown as string, 'phone')).resolves.toEqual({ message: 'Logged out successfully' });
    expect(usersService.endSession).not.toHaveBeenCalled();
  });
});
