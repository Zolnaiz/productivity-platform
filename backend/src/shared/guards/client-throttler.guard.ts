/**
 * Request limits, counted per person.
 *
 * They were counted per address, and an address is not a person. Everybody in one office reaches the server from one,
 * and behind the web container the server saw only that container's: every limit meant for one client was shared by the
 * whole company. The eleventh person to sign in within a minute was refused, each morning.
 *
 * Now a request with a valid token counts against the person it belongs to. Without one it counts against the address
 * the outermost proxy saw (app-config.ts, `trust proxy`), and a sign-in against that address and the account together.
 */
import { ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import {
  InjectThrottlerOptions,
  InjectThrottlerStorage,
  Throttle,
  ThrottlerGuard,
  ThrottlerModuleOptions,
  ThrottlerOptions,
  ThrottlerStorage,
} from '@nestjs/throttler';
import { normalizeEmail } from '../../auth/invitation-token';
import { apiError, ErrorCode } from '../errors/api-error';

type ClientRequest = { ip?: string; headers?: Record<string, unknown>; body?: { email?: unknown } };

/** A company of a few hundred may sign in within one minute; somebody trying account after account is stopped. */
export const SIGN_INS_PER_ADDRESS = 300;

const SIGN_IN = 'throttle:sign-in';

/** The general limit, and the one by address that only sign-ins have. */
export const throttlersFor = (general: { ttl: number; limit: number }): ThrottlerOptions[] => [
  general,
  {
    name: 'address',
    ttl: 60_000,
    limit: SIGN_INS_PER_ADDRESS,
    getTracker: (req: ClientRequest) => `address:${req.ip}`,
    skipIf: (context: ExecutionContext) => !Reflect.getMetadata(SIGN_IN, context.getHandler()),
  },
];

/** Ten tries a minute at one account from one address: slows guessing, and colleagues do not use up each other's. */
export const LimitSignIns = (): MethodDecorator => (target, key, descriptor) => {
  SetMetadata(SIGN_IN, true)(target, key, descriptor);
  Throttle({
    default: {
      limit: 10,
      ttl: 60_000,
      getTracker: (req: ClientRequest) => `sign-in:${req.ip}:${normalizeEmail(String(req.body?.email ?? ''))}`,
    },
  })(target, key, descriptor);
};

@Injectable()
export class ClientThrottlerGuard extends ThrottlerGuard {
  constructor(
    @InjectThrottlerOptions() options: ThrottlerModuleOptions,
    @InjectThrottlerStorage() storage: ThrottlerStorage,
    reflector: Reflector,
    private readonly jwt: JwtService,
  ) {
    super(options, storage, reflector);
  }

  protected async getTracker(req: ClientRequest): Promise<string> {
    const person = this.signedInAs(req);
    return person ? `person:${person}` : `address:${req.ip}`;
  }

  /** The person whose token this is. Verified: a made-up token would otherwise be a new caller on every request. */
  private signedInAs(req: ClientRequest): string | null {
    const [scheme, token] = String(req.headers?.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) return null;
    try {
      return this.jwt.verify<{ sub?: string }>(token).sub ?? null;
    } catch {
      return null;
    }
  }

  protected async throwThrottlingException(): Promise<void> {
    throw apiError(ErrorCode.TooManyRequests);
  }
}
