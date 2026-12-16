/**
 * Guard for operations routes: verifies the bearer token, checks through ActiveAccounts that its user is still
 * active and on the token's session version, and puts the user (id, role, organisation) on the request; a token
 * without an organisation is refused. ALLOW_PUBLIC_OPERATIONS (development only) lets requests
 * without a token through as anonymous, which PermissionsGuard then interprets.
 */
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { apiError, ErrorCode } from '../../shared/errors/api-error';
import { ActiveAccounts } from './active-accounts';

type JwtPayload = {
  sub?: string;
  id?: string;
  email?: string;
  role?: string;
  organizationId?: string;
  orgId?: string;
  permissions?: string[];
  /** Session version at issue (AuthService); absent on tokens issued before versions were added. */
  ver?: number;
};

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
    private readonly accounts: ActiveAccounts,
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

    try {
      const payload = this.jwtService.verify<JwtPayload>(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });

      request.user = {
        id: payload.sub || payload.id,
        email: payload.email,
        role: payload.role,
        organizationId: payload.organizationId || payload.orgId,
        permissions: payload.permissions || [],
      };

      if (!request.user.organizationId && !allowPublicOperations) {
        throw apiError(ErrorCode.AuthOrganizationRequired);
      }

      // A valid signature is not enough: the account may have been deactivated,
      // deleted or signed out since the token was issued. 401, so clients try a
      // refresh, which fails the same way and sends them to sign in.
      const account = request.user.id ? await this.accounts.find(request.user.id, payload.ver) : null;
      if (!account || !account.isActive || (payload.ver !== undefined && payload.ver !== account.tokenVersion)) {
        throw apiError(ErrorCode.AuthSessionExpired);
      }

      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }

      throw apiError(ErrorCode.AuthTokenInvalid);
    }
  }
}
