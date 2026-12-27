/**
 * Whether a token still speaks for somebody.
 *
 * A signature says who a token was issued to, not what has happened since. Taken at its word for the hour it lasts, a
 * token let a person who had been dismissed go on reading and changing the organization's work, let a demoted
 * administrator go on administering, and outlived the password change made because it had been stolen. So both guards
 * (jwt.strategy.ts, operations-auth.guard.ts) load the account and ask this, on every request.
 */
import { User } from '../users/entities/user.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';

/** Refuses somebody whose organization the operator has suspended (src/cli/organizations.ts). */
export const assertOrganizationOpen = (user: Pick<User, 'organization'>) => {
  if (user.organization?.isActive === false) throw apiError(ErrorCode.AuthOrganizationSuspended);
};

/** Returns the account a verified token belongs to, or refuses. `ver` is absent from tokens issued before it existed. */
export const assertLive = (user: User | null, token: { ver?: number }): User => {
  if (!user) throw apiError(ErrorCode.AuthUserNotFound);
  if (!user.isActive) throw apiError(ErrorCode.AuthAccountInactive);
  // Signed out everywhere: a password change or reset, or a logout, moved the version on.
  if (token.ver !== undefined && token.ver !== (user.tokenVersion ?? 0)) throw apiError(ErrorCode.AuthSessionExpired);
  assertOrganizationOpen(user);
  return user;
};
