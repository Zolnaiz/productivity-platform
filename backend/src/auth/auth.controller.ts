/**
 * /auth routes: register, login, refresh (HttpOnly cookie or body token), logout, profile, change and reset
 * password. Thin: validation is in the DTOs, the rules are in AuthService.
 */
import {
  Controller,
  Post,
  Body,
  UseGuards,
  Get,
  Request,
  HttpCode,
  HttpStatus,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { Public } from '../shared/decorators/public.decorator';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { ChangeEmailDto } from './dto/change-email.dto';
import { ConfirmEmailDto } from './dto/confirm-email.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { clearRefreshCookie, deliverSession, readRefreshCookie } from './session-cookie';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { LimitSignIns } from '../shared/guards/client-throttler.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
  ) {}

  /** Secure cookies in production, where the site is served over HTTPS. */
  private get secureCookies() {
    return this.configService.get<string>('NODE_ENV') === 'production';
  }

  /**
   * Whether anyone may create a new organization here. A server open to the
   * internet sets ALLOW_REGISTRATION=false, so people join only by invitation
   * (Team -> Invite). Unset means open, as before.
   */
  private get registrationOpen() {
    const flag = this.configService.get<boolean | string>('ALLOW_REGISTRATION');
    return flag !== false && flag !== 'false';
  }

  // Per client, like forgot/reset-password: limits sign-up floods.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Public()
  @Post('register')
  async register(@Body() registerDto: RegisterDto, @Request() req, @Res({ passthrough: true }) res) {
    if (!this.registrationOpen) throw apiError(ErrorCode.RegistrationClosed);
    return deliverSession(req, res, await this.authService.register(registerDto), this.secureCookies);
  }

  @LimitSignIns()
  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(@Body() loginDto: LoginDto, @Request() req, @Res({ passthrough: true }) res) {
    return deliverSession(req, res, await this.authService.login(loginDto), this.secureCookies);
  }

  /**
   * The refresh token comes in the body (the phone) or the HttpOnly cookie (the browser).
   *
   * Every page that is opened or reloaded asks once, with no access token yet to say whose it is, so this is counted
   * for a whole office at one address.
   */
  @Throttle({ default: { limit: 1200, ttl: 60_000 } })
  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(@Body() refreshTokenDto: RefreshTokenDto, @Request() req, @Res({ passthrough: true }) res) {
    const token = refreshTokenDto?.refreshToken || readRefreshCookie(req);
    if (!token) throw apiError(ErrorCode.AuthSessionExpired);

    return deliverSession(req, res, await this.authService.refreshToken(token), this.secureCookies);
  }

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(@Request() req, @Res({ passthrough: true }) res) {
    clearRefreshCookie(res, this.secureCookies);
    return this.authService.logout(req.user.id, req.user.sessionId);
  }

  /** For a lost phone, or a computer left signed in: ends every other session; this device goes on with a new one. */
  @UseGuards(JwtAuthGuard)
  @Post('logout-others')
  @HttpCode(HttpStatus.OK)
  async logoutOthers(@Request() req, @Res({ passthrough: true }) res) {
    return deliverSession(req, res, await this.authService.logoutOthers(req.user.id), this.secureCookies);
  }

  @UseGuards(JwtAuthGuard)
  @Get('profile')
  getProfile(@Request() req) {
    return this.authService.getProfile(req.user.id);
  }

  @UseGuards(JwtAuthGuard)
  @Get('me')
  getMe(@Request() req) {
    return this.authService.getProfile(req.user.id);
  }

  // Tighter than the global limit: this endpoint sends mail and guesses tokens.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Public()
  @Post('forgot-password')
  async forgotPassword(@Body() forgotPasswordDto: ForgotPasswordDto) {
    return this.authService.forgotPassword(forgotPasswordDto.email);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() resetPasswordDto: ResetPasswordDto) {
    return this.authService.resetPassword(resetPasswordDto.token, resetPasswordDto.password);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Public()
  @Post('confirm-email')
  @HttpCode(HttpStatus.OK)
  confirmEmail(@Body() body: ConfirmEmailDto) {
    return this.authService.confirmEmail(body.token);
  }

  // Sends mail, so tighter than the global limit.
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post('confirm-email/resend')
  @HttpCode(HttpStatus.OK)
  resendEmailConfirmation(@Request() req) {
    return this.authService.resendEmailConfirmation(req.user.id);
  }

  // Guesses the password and sends mail, so tighter than the global limit.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post('change-email')
  @HttpCode(HttpStatus.OK)
  changeEmail(@Request() req, @Body() body: ChangeEmailDto) {
    return this.authService.changeEmail(req.user.id, body.currentPassword, body.email);
  }

  // As many tries at the password as signing in allows (LimitSignIns), not the 120 of an ordinary request.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @UseGuards(JwtAuthGuard)
  @Post('change-password')
  async changePassword(
    @Request() req,
    @Body() changePasswordDto: ChangePasswordDto,
    @Res({ passthrough: true }) res?,
  ) {
    const session = await this.authService.changePassword(
      req.user.id,
      changePasswordDto.currentPassword,
      changePasswordDto.newPassword,
    );
    return res ? deliverSession(req, res, session, this.secureCookies) : session;
  }
}
