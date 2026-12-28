/**
 * Sign-up, sign-in and token lifecycle. Issues short-lived access tokens and refresh tokens (separate secret), hashes
 * passwords, handles forgot/reset-password mails, and creates the first organisation and owner on registration.
 */
import { randomUUID } from 'crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DataSource, EntityManager } from 'typeorm';
import { UsersService } from '../users/users.service';
import { OrganizationsService } from '../organizations/organizations.service';
import { User } from '../users/entities/user.entity';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UserRole } from '../shared/constants';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { MAILER, Mailer } from '../shared/mail/mailer';
import { MailLanguage, mailLanguageOf } from '../shared/mail/wording';
import { assertOrganizationOpen, isEnded, sessionOf, SessionToken } from './live-account';
import { createInvitationToken, hashInvitationToken, hashesMatch, normalizeEmail } from './invitation-token';
import { CONFIRM_EMAIL_LIFETIME, confirmEmailMail } from './confirm-email-mail';
import {
  PASSWORD_RESET_COOLDOWN_MS,
  PASSWORD_RESET_TTL_MS,
  passwordResetMail,
} from './password-reset-mail';

const durationToSeconds = (duration: string) => {
  const match = duration.trim().match(/^(\d+)([smhd])?$/);

  if (!match) {
    return undefined;
  }

  const value = Number(match[1]);
  const unit = match[2] || 's';
  const multipliers: Record<string, number> = {
    s: 1,
    m: 60,
    h: 60 * 60,
    d: 24 * 60 * 60,
  };

  return value * multipliers[unit];
};

/** Two people registering the same address or name in the same moment: the database lets one through (23505). */
const takenBy = (error: unknown) => {
  const driver = (error as { driverError?: { code?: string; table?: string } } | null)?.driverError;
  if (driver?.code !== '23505') return null;
  return driver.table === 'organizations' ? ErrorCode.AuthOrganizationTaken : ErrorCode.AuthEmailTaken;
};

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly organizationsService: OrganizationsService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @Inject(MAILER) private readonly mailer: Mailer,
    // For registration's transaction; optional so a unit test can build the service without a database.
    @Optional() private readonly dataSource?: DataSource,
  ) {}

  async validateUser(email: string, password: string): Promise<User> {
    const user = await this.usersService.validateUser(email, password);

    if (!user) {
      throw apiError(ErrorCode.AuthInvalidCredentials);
    }

    if (!user.isActive) {
      throw apiError(ErrorCode.AuthAccountInactive);
    }
    assertOrganizationOpen(user);

    return user;
  }

  async login(loginDto: LoginDto) {
    const user = await this.validateUser(loginDto.email, loginDto.password);
    this.logger.log(`Signed in: user ${user.id}`);
    return this.buildAuthResponse(user);
  }

  async register(registerDto: RegisterDto) {
    const existingUser = await this.usersService.findByEmail(registerDto.email);
    if (existingUser) {
      throw apiError(ErrorCode.AuthEmailTaken);
    }

    // Together or not at all: an organization saved without its owner holds its name for ever, and nobody can enter it.
    const save = (manager?: EntityManager) => this.createOrganizationAndOwner(registerDto, manager);
    const { organization, user } = await (this.dataSource ? this.dataSource.transaction(save) : save()).catch((error) => {
      const taken = takenBy(error);
      throw taken ? apiError(taken) : error;
    });

    user.organization = organization;
    this.logger.log(`Organization ${organization.id} registered by user ${user.id}`);
    // Not awaited: a slow mail server must not hold up the first sign-in, and the link can be asked for again.
    void this.sendEmailConfirmation(user);
    return this.buildAuthResponse(user);
  }

  private async createOrganizationAndOwner(registerDto: RegisterDto, manager?: EntityManager) {
    const organization = await this.organizationsService.create({
      name: registerDto.organizationName,
      contactEmail: registerDto.email,
      phone: registerDto.phone,
      settings: {
        language: 'mn',
        timezone: 'Asia/Ulaanbaatar',
        currency: 'MNT',
        theme: 'light',
      },
      isActive: true,
    }, manager);

    const user = await this.usersService.create(
      {
        firstName: registerDto.firstName,
        lastName: registerDto.lastName,
        email: registerDto.email,
        password: registerDto.password,
        // Whoever registers a workspace owns it. As `admin` they could not
        // open its settings - its time zone, language and close day - and
        // could not appoint a second administrator, since nobody may hand
        // out their own level.
        role: UserRole.ORGANIZATION_ADMIN,
        position: registerDto.position,
        phone: registerDto.phone,
        isActive: true,
      },
      organization.id,
      manager,
    );

    return { organization, user };
  }

  async refreshToken(refreshToken: string) {
    const payload = this.verifyRefreshToken(refreshToken);
    // Outside any catch: a database that does not answer is a server error the client waits out. Answered as an
    // expired session, as it was, it signed out everybody whose hour was up at that moment.
    const user = await this.usersService.findById(payload.sub);

    // Signed out on that device, or issued before the last password change or reset: that session is over.
    if (!user || !user.isActive || isEnded(user, payload) || (payload.ver ?? 0) !== (user.tokenVersion ?? 0)) {
      throw apiError(ErrorCode.AuthSessionExpired);
    }
    assertOrganizationOpen(user);

    return this.buildAuthResponse(user, sessionOf(payload));
  }

  private verifyRefreshToken(refreshToken: string): SessionToken & { sub: string } {
    try {
      return this.jwtService.verify(refreshToken, { secret: this.refreshSecret() });
    } catch (error) {
      this.logger.warn(`Refresh token refused: ${error.message}`);
      throw apiError(ErrorCode.AuthSessionExpired);
    }
  }

  /**
   * Signs out the device that asks; the person's others stay signed in. Always answers
   * success, so a client that is leaving anyway never gets stuck on an error.
   */
  async logout(userId: string, sessionId: string) {
    this.logger.log(`Logout for user: ${userId}`);
    if (userId) {
      try {
        await this.usersService.endSession(userId, sessionId, Math.floor(Date.now() / 1000) + this.refreshLifetime());
      } catch (error) {
        this.logger.error(`Could not end the session on logout: ${error.message}`);
      }
    }
    return { message: 'Logged out successfully' };
  }

  /** Ends every session of the account, a lost phone's too, and answers with a new one for the device that asked. */
  async logoutOthers(userId: string) {
    await this.usersService.endSessions(userId);
    await this.forgetPhones(userId);
    const user = await this.usersService.findById(userId);
    if (!user) throw apiError(ErrorCode.AuthUserNotFound);
    this.logger.log(`Other sessions ended for user: ${userId}`);
    return this.buildAuthResponse(user);
  }

  /**
   * Changes the password and ends every other session. The device that
   * changed it gets a new session with the answer, so it stays signed in.
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.usersService.changePassword(userId, currentPassword, newPassword);
    await this.forgetPhones(userId);
    return { message: 'Password changed successfully', ...this.buildAuthResponse(user) };
  }

  /**
   * Starts a password reset.
   *
   * The answer is the same whether or not the address belongs to anyone, so
   * the form cannot be used to find out who has an account. Only the hash of
   * the token is stored; the raw token exists in the email alone.
   */
  async forgotPassword(email: string) {
    const answer = {
      message: 'If this email is registered, password reset instructions will be sent',
    };
    const user = await this.usersService.findByEmail(normalizeEmail(email));

    if (!user || !user.isActive) {
      return answer;
    }

    // Issued less than a cooldown ago: the earlier mail is still on its way.
    const issuedAt = user.resetPasswordExpires
      ? new Date(user.resetPasswordExpires).getTime() - PASSWORD_RESET_TTL_MS
      : 0;
    if (Date.now() - issuedAt < PASSWORD_RESET_COOLDOWN_MS) {
      return answer;
    }

    // Not awaited: storing the token and talking to SMTP take time an
    // unknown address does not, and that difference would reveal which
    // addresses are registered.
    void this.issuePasswordReset(user);

    return answer;
  }

  private async issuePasswordReset(user: User) {
    const token = createInvitationToken();

    try {
      await this.usersService.setResetToken(
        user.id,
        hashInvitationToken(token),
        new Date(Date.now() + PASSWORD_RESET_TTL_MS),
      );
      await this.mailer.send({
        to: user.email,
        ...passwordResetMail(this.languageOf(user), token, this.configService.get<string>('APP_BASE_URL') ?? ''),
      });
    } catch {
      // The request can be repeated; nothing about the failure reaches the caller.
      this.logger.warn(`Could not issue a password reset for user ${user.id}`);
    }
  }

  /** Sets a new password from a reset token. Wrong, expired and used tokens are indistinguishable. */
  async resetPassword(token: string, password: string) {
    const tokenHash = hashInvitationToken(token);
    const user = await this.usersService.findByResetToken(tokenHash);

    if (
      !user ||
      !user.resetPasswordToken ||
      !hashesMatch(user.resetPasswordToken, tokenHash) ||
      !user.resetPasswordExpires ||
      new Date(user.resetPasswordExpires).getTime() <= Date.now() ||
      !user.isActive
    ) {
      throw apiError(ErrorCode.PasswordResetInvalid);
    }

    // Consumed conditionally: of two requests racing with one token, only the
    // one whose write still finds the token in place wins.
    if (!(await this.usersService.completePasswordReset(user.id, tokenHash, password))) {
      throw apiError(ErrorCode.PasswordResetInvalid);
    }
    await this.forgetPhones(user.id);
    this.logger.log(`Password reset completed for user ${user.id}`);

    return { message: 'Password has been reset' };
  }

  /** The language a person reads: their own choice, else the organization's. */
  private languageOf(user: User): MailLanguage {
    return (user.language === 'mn' || user.language === 'en' ? user.language : undefined) ?? mailLanguageOf(user.organization?.settings) ?? 'mn';
  }

  /**
   * Whether to ask this person to confirm their address: the owner of an organization, whom nobody above can hand a
   * new password, on a server that can send the mail. It never holds anybody back from working.
   */
  private needsEmailConfirmation(user: User) {
    return (
      user.role === UserRole.ORGANIZATION_ADMIN &&
      !user.emailVerified &&
      this.configService.get<string>('MAIL_TRANSPORT') === 'smtp' &&
      Boolean(this.configService.get<string>('APP_BASE_URL'))
    );
  }

  /** Moves the account to another address and asks for that one to be confirmed. */
  async changeEmail(userId: string, currentPassword: string, email: string) {
    const user = await this.usersService.changeEmail(userId, currentPassword, email);
    this.logger.log(`Address changed by user ${userId}`);
    void this.sendEmailConfirmation(user);
    return this.toAuthUser(user);
  }

  /** Sends the link again to whoever asks for it from their own account. */
  async resendEmailConfirmation(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) throw apiError(ErrorCode.AuthUserNotFound);
    return { sent: await this.sendEmailConfirmation(user) };
  }

  /** Answers whether the mail was handed over; a failure never undoes what it followed. */
  private async sendEmailConfirmation(user: User) {
    if (!this.needsEmailConfirmation(user)) return false;
    try {
      // The address is in the token, so a link sent to an old one confirms nothing about the new.
      const token = this.jwtService.sign(
        { sub: user.id, email: user.email },
        { secret: this.confirmEmailSecret(), expiresIn: CONFIRM_EMAIL_LIFETIME },
      );
      await this.mailer.send({
        to: user.email,
        ...confirmEmailMail(this.languageOf(user), token, this.configService.get<string>('APP_BASE_URL') ?? ''),
      });
      return true;
    } catch {
      this.logger.warn(`Could not send the address confirmation of user ${user.id}`);
      return false;
    }
  }

  /** Opening the same link twice is harmless: it says the same thing about the same address. */
  async confirmEmail(token: string) {
    let claim: { sub: string; email: string };
    try {
      claim = this.jwtService.verify(token, { secret: this.confirmEmailSecret() });
    } catch {
      throw apiError(ErrorCode.EmailConfirmationInvalid);
    }
    if (!(await this.usersService.markEmailVerified(claim.sub, claim.email))) {
      throw apiError(ErrorCode.EmailConfirmationInvalid);
    }
    this.logger.log(`Address confirmed by user ${claim.sub}`);
    return { message: 'Email address confirmed' };
  }

  async getProfile(userId: string) {
    const user = await this.usersService.findById(userId);
    if (!user) {
      throw apiError(ErrorCode.AuthUserNotFound);
    }

    return this.toAuthUser(user);
  }

  async validateToken(token: string) {
    try {
      return this.jwtService.verify(token);
    } catch (error) {
      this.logger.error(`Token validation failed: ${error.message}`);
      return null;
    }
  }

  /** Tokens and profile: for a new sign-in unless `sessionId` names the one being renewed. */
  private buildAuthResponse(user: User, sessionId: string = randomUUID()) {
    return {
      ...this.generateTokens(user, sessionId),
      user: this.toAuthUser(user),
    };
  }

  private generateTokens(user: User, sessionId: string) {
    const accessTokenExpiresIn = this.configService.get<string>('JWT_EXPIRES_IN', '1h');
    const payload = {
      sub: user.id,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId || user.organization?.id,
      // Ends the access token with the session, not an hour after it (live-account.ts).
      ver: user.tokenVersion ?? 0,
      sid: sessionId,
    };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: accessTokenExpiresIn as any,
    });

    const refreshToken = this.jwtService.sign(
      { sub: user.id, ver: user.tokenVersion ?? 0, sid: sessionId },
      {
        secret: this.refreshSecret(),
        expiresIn: this.refreshExpiresIn() as any,
      },
    );

    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: durationToSeconds(accessTokenExpiresIn) || 3600,
    };
  }

  /** The sessions have ended by now, which is what was asked; a phone still told of notices is not worth an error. */
  private async forgetPhones(userId: string) {
    try {
      await this.usersService.forgetPhones(userId);
    } catch (error) {
      this.logger.error(`Could not stop notices to the phones of user ${userId}: ${error.message}`);
    }
  }

  private refreshExpiresIn() {
    return this.configService.get<string>('JWT_REFRESH_EXPIRES_IN', '7d');
  }

  /** How many seconds a refresh token lasts; a year when the setting is written in a way only the token library reads. */
  private refreshLifetime() {
    return durationToSeconds(this.refreshExpiresIn()) ?? 365 * 24 * 60 * 60;
  }

  private toAuthUser(user: User) {
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      fullName: user.fullName,
      role: user.role,
      organizationId: user.organizationId || user.organization?.id,
      organization: user.organization,
      avatarUrl: user.profileImageUrl,
      phoneNumber: user.phone,
      language: user.language ?? undefined,
      isActive: user.isActive,
      needsEmailConfirmation: this.needsEmailConfirmation(user),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }

  /** Its own secret, so the link in a mail can never be used as a session, nor a session as the link. */
  private confirmEmailSecret() {
    return `${this.configService.get<string>('JWT_SECRET', 'dev-secret-change-me')}-confirm-email`;
  }

  private refreshSecret() {
    return (
      this.configService.get<string>('JWT_REFRESH_SECRET') ||
      `${this.configService.get<string>('JWT_SECRET', 'dev-secret-change-me')}-refresh`
    );
  }
}
