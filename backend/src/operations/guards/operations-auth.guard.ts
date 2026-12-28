/**
 * Guard for operations routes: verifies the bearer token, loads the account it was issued to and puts that person
 * (id, role and organisation as they are now, not as the token remembers them) on the request; a token without an organisation is refused. ALLOW_PUBLIC_OPERATIONS (development only) lets requests
 * without a token through as anonymous, which PermissionsGuard then interprets.
 */
import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Request } from 'express';
import { assertLive, SessionToken } from '../../auth/live-account';
import { apiError, ErrorCode } from '../../shared/errors/api-error';
import { User } from '../../users/entities/user.entity';

type JwtPayload = SessionToken & { sub?: string };

type RequestWithUser = Request & {
  /**
   * Set when `ALLOW_PUBLIC_OPERATIONS` let an unauthenticated request through.
   * `PermissionsGuard` reads it rather than the flag, so the development
   * switch is interpreted in exactly one place.
   */
  anonymousOperations?: boolean;
  user?: {
    id?: string;
    email?: string;
    firstName?: string;
    lastName?: string;
    role?: string;
    organizationId?: string;
    permissions: string[];
  };
};

const toBoolean = (value: unknown) => value === true || String(value).toLowerCase() === 'true';

@Injectable()
export class OperationsAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const allowPublicOperations = toBoolean(this.configService.get('ALLOW_PUBLIC_OPERATIONS'));
    const authHeader = request.headers.authorization;

    if (!authHeader) {
      if (allowPublicOperations) {
        request.anonymousOperations = true;
        return true;
      }

      throw apiError(ErrorCode.AuthTokenMissing);
    }

    const parts = authHeader.split(' ');
    const [scheme, token] = parts;
    if (parts.length !== 2 || scheme !== 'Bearer' || !token) {
      throw apiError(ErrorCode.AuthTokenInvalid);
    }

    const payload = this.verify(token);
    const user = assertLive(await this.accountOf(payload.sub), payload);

    if (!user.organizationId && !allowPublicOperations) {
      throw apiError(ErrorCode.AuthOrganizationRequired);
    }

    request.user = {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      organizationId: user.organizationId,
      permissions: [],
    };
    return true;
  }

  private verify(token: string): JwtPayload & { sub: string } {
    try {
      const payload = this.jwtService.verify<JwtPayload>(token, { secret: this.configService.get<string>('JWT_SECRET') });
      if (payload.sub) return { ...payload, sub: payload.sub };
    } catch {
      // Expired, or not ours: answered below like a token that names nobody.
    }
    throw apiError(ErrorCode.AuthTokenInvalid);
  }

  /** Outside verify's catch: a database that does not answer is our failure, and must not sign anybody out. */
  private accountOf(id: string) {
    return this.users.findOne({ where: { id }, relations: ['organization'] });
  }
}
