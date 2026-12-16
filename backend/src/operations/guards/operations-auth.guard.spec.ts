/** Unit test for operations-auth.guard.ts: OperationsAuthGuard. */
import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OperationsAuthGuard } from './operations-auth.guard';
import { AccountState, ActiveAccounts } from './active-accounts';

const createContext = (authorization?: string) =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({
        headers: authorization ? { authorization } : {},
      }),
    }),
  }) as any;

const createGuard = ({
  allowPublicOperations = false,
  payload,
  verifyError,
  account = { isActive: true, tokenVersion: 0 },
}: {
  allowPublicOperations?: boolean;
  payload?: Record<string, unknown>;
  verifyError?: Error;
  account?: AccountState | null;
}) => {
  const jwtService = {
    verify: jest.fn(() => {
      if (verifyError) {
        throw verifyError;
      }

      return (
        payload || {
          sub: 'user-1',
          email: 'owner@example.com',
          role: 'admin',
          organizationId: 'org-1',
          permissions: ['operations:read'],
        }
      );
    }),
  } as unknown as JwtService;

  const configService = {
    get: jest.fn((key: string) => {
      if (key === 'ALLOW_PUBLIC_OPERATIONS') {
        return allowPublicOperations;
      }

      if (key === 'JWT_SECRET') {
        return 'test-secret';
      }

      return undefined;
    }),
  } as unknown as ConfigService;

  // Stands in for the database row the guard checks the token against.
  const accounts = { find: jest.fn(async () => account) } as unknown as ActiveAccounts;

  return {
    guard: new OperationsAuthGuard(jwtService, configService, accounts),
    jwtService,
    accounts,
  };
};

describe('OperationsAuthGuard', () => {
  it('allows public access when explicitly enabled', async () => {
    const { guard } = createGuard({ allowPublicOperations: true });

    await expect(guard.canActivate(createContext())).resolves.toBe(true);
  });

  it('rejects missing bearer token by default', async () => {
    const { guard } = createGuard({});

    await expect(guard.canActivate(createContext())).rejects.toThrow(UnauthorizedException);
  });

  it('rejects malformed authorization headers', async () => {
    const { guard } = createGuard({});

    await expect(guard.canActivate(createContext('Token abc'))).rejects.toThrow(UnauthorizedException);
  });

  it('rejects authorization headers with extra parts', async () => {
    const { guard } = createGuard({});

    await expect(guard.canActivate(createContext('Bearer token extra'))).rejects.toThrow(UnauthorizedException);
  });

  it('attaches verified user payload to the request', async () => {
    const { guard, jwtService } = createGuard({});
    const request = {
      headers: { authorization: 'Bearer smoke-token' },
    };
    const context = {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as any;

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(jwtService.verify).toHaveBeenCalledWith('smoke-token', { secret: 'test-secret' });
    expect((request as any).user).toEqual({
      id: 'user-1',
      email: 'owner@example.com',
      role: 'admin',
      organizationId: 'org-1',
      permissions: ['operations:read'],
    });
  });

  it('requires organization context unless public operations are enabled', async () => {
    const { guard } = createGuard({
      payload: {
        sub: 'user-1',
        email: 'owner@example.com',
        role: 'admin',
      },
    });

    await expect(guard.canActivate(createContext('Bearer smoke-token'))).rejects.toThrow(UnauthorizedException);
  });

  it('rejects invalid or expired tokens', async () => {
    const { guard } = createGuard({ verifyError: new Error('jwt expired') });

    await expect(guard.canActivate(createContext('Bearer expired-token'))).rejects.toThrow(UnauthorizedException);
  });
  it('refuses the token of a deactivated or deleted account', async () => {
    for (const account of [{ isActive: false, tokenVersion: 0 }, null]) {
      const { guard } = createGuard({ account });

      await expect(guard.canActivate(createContext('Bearer smoke-token'))).rejects.toMatchObject({
        status: 401,
        response: expect.objectContaining({ errorCode: 'AUTH_SESSION_EXPIRED' }),
      });
    }
  });

  it('refuses a token issued before the session version moved on', async () => {
    const payload = { sub: 'user-1', role: 'admin', organizationId: 'org-1', ver: 1 };
    const { guard } = createGuard({ payload, account: { isActive: true, tokenVersion: 2 } });

    await expect(guard.canActivate(createContext('Bearer smoke-token'))).rejects.toThrow(UnauthorizedException);
  });

  it('accepts a token without a version, issued before versions were added', async () => {
    const payload = { sub: 'user-1', role: 'admin', organizationId: 'org-1' };
    const { guard, accounts } = createGuard({ payload, account: { isActive: true, tokenVersion: 3 } });

    await expect(guard.canActivate(createContext('Bearer smoke-token'))).resolves.toBe(true);
    expect(accounts.find).toHaveBeenCalledWith('user-1', undefined);
  });
});
