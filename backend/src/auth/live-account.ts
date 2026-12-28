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

/** What a verified token says of the sign-in it came from. `ver` and `sid` are absent from tokens issued before each existed. */
export interface SessionToken {
  ver?: number;
  sid?: string;
  iat?: number;
}

/**
 * Which sign-in a token belongs to: one per device, kept when its tokens are renewed. A token from before sign-ins had
 * ids is told apart by when it was issued, so it can be ended too.
 */
export const sessionOf = (token: SessionToken) => token.sid ?? `issued-${token.iat ?? 0}`;

/** Whether the person signed this device out. */
export const isEnded = (user: Pick<User, 'endedSessions'>, token: SessionToken) => sessionOf(token) in (user.endedSessions ?? {});

/** Returns the account a verified token belongs to, or refuses. */
export const assertLive = (user: User | null, token: SessionToken): User => {
  if (!user) throw apiError(ErrorCode.AuthUserNotFound);
  if (!user.isActive) throw apiError(ErrorCode.AuthAccountInactive);
  // Signed out on this device, or everywhere: a password change or reset, or "sign out my other devices", moved the
  // version on.
  if (isEnded(user, token)) throw apiError(ErrorCode.AuthSessionExpired);
  if (token.ver !== undefined && token.ver !== (user.tokenVersion ?? 0)) throw apiError(ErrorCode.AuthSessionExpired);
  assertOrganizationOpen(user);
  return user;
};
