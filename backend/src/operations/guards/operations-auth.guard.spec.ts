/** Unit test for operations-auth.guard.ts: who a token lets in, and who it no longer does. */
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { OperationsAuthGuard } from './operations-auth.guard';

const account = {
  id: 'user-1',
  email: 'owner@example.com',
  firstName: 'Bat',
  lastName: 'Dorj',
  role: 'admin',
  organizationId: 'org-1',
  organization: { id: 'org-1', isActive: true },
  isActive: true,
  tokenVersion: 2,
};

const enter = async ({
  authorization = 'Bearer token',
  allowPublic = false,
  payload = { sub: 'user-1', ver: 2 } as Record<string, unknown> | Error,
  user = account as object | null,
  database = undefined as Error | undefined,
} = {}) => {
  const request = { headers: authorization ? { authorization } : {} } as Record<string, any>;
  const jwt = {
    verify: jest.fn(() => {
      if (payload instanceof Error) throw payload;
      return payload;
    }),
  };
  const config = { get: (key: string) => (key === 'ALLOW_PUBLIC_OPERATIONS' ? allowPublic : 'test-secret') };
  const users = { findOne: jest.fn(async () => { if (database) throw database; return user; }) };
  const guard = new OperationsAuthGuard(jwt as unknown as JwtService, config as unknown as ConfigService, users as never);
  const allowed = await guard.canActivate({ switchToHttp: () => ({ getRequest: () => request }) } as never);
  return { allowed, request };
};

const refusal = (options: Parameters<typeof enter>[0]) =>
  enter(options).then(
    () => 'let in',
    (error) => error.getResponse?.().errorCode ?? error.message,
  );

describe('OperationsAuthGuard', () => {
  it('puts the person on the request as they are now, not as the token remembers them', async () => {
    const { allowed, request } = await enter({ payload: { sub: 'user-1', ver: 2, role: 'organization_admin', organizationId: 'org-9' } });
    expect(allowed).toBe(true);
    expect(request.user).toEqual({
      id: 'user-1', email: 'owner@example.com', firstName: 'Bat', lastName: 'Dorj', role: 'admin', organizationId: 'org-1', permissions: [],
    });
  });

  it('refuses a missing, malformed, expired or nameless token', async () => {
    expect(await refusal({ authorization: '' })).toBe('AUTH_TOKEN_MISSING');
    expect(await refusal({ authorization: 'Token abc' })).toBe('AUTH_TOKEN_INVALID');
    expect(await refusal({ authorization: 'Bearer token extra' })).toBe('AUTH_TOKEN_INVALID');
    expect(await refusal({ payload: new Error('jwt expired') })).toBe('AUTH_TOKEN_INVALID');
    expect(await refusal({ payload: {} })).toBe('AUTH_TOKEN_INVALID');
  });

  it('refuses a valid token whose account, session or organization has ended', async () => {
    expect(await refusal({ user: null })).toBe('AUTH_USER_NOT_FOUND');
    expect(await refusal({ user: { ...account, isActive: false } })).toBe('AUTH_ACCOUNT_INACTIVE');
    expect(await refusal({ user: { ...account, tokenVersion: 3 } })).toBe('AUTH_SESSION_EXPIRED');
    expect(await refusal({ user: { ...account, organization: { isActive: false } } })).toBe('AUTH_ORGANIZATION_SUSPENDED');
    expect(await refusal({ user: { ...account, organizationId: undefined } })).toBe('AUTH_ORGANIZATION_REQUIRED');
  });

  it('takes a token issued before versions were written into them', async () => {
    expect((await enter({ payload: { sub: 'user-1' } })).allowed).toBe(true);
  });

  it('does not call a database failure an invalid token, which would sign everybody out', async () => {
    expect(await refusal({ database: new Error('connection refused') })).toBe('connection refused');
  });

  it('allows requests without a token only when public operations are switched on', async () => {
    const { allowed, request } = await enter({ authorization: '', allowPublic: true });
    expect(allowed).toBe(true);
    expect(request.anonymousOperations).toBe(true);
  });
});
