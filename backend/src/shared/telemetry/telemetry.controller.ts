/**
 * POST /telemetry/errors and /telemetry/screens: what the web (utils/telemetry.ts) and phone (services/telemetry.dart)
 * apps report, passed on by TelemetryService. The caller's identity is not passed to it.
 */
import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { NotAudited } from '../decorators/not-audited.decorator';
import { Public } from '../decorators/public.decorator';
import { screenOf } from './telemetry';
import { ClientErrorDto, ScreenViewDto } from './telemetry.dto';
import { TelemetryService } from './telemetry.service';

const ACCEPTED = { accepted: true };

@ApiTags('system')
@Controller('telemetry')
@UseGuards(JwtAuthGuard)
export class TelemetryController {
  constructor(private readonly telemetry: TelemetryService) {}

  /** Open to all: the sign-in page can break too. */
  @Post('errors')
  @Public()
  @NotAudited()
  @HttpCode(202)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'An error in the web or phone app' })
  reportError(@Body() { screen, ...report }: ClientErrorDto) {
    void this.telemetry.error({ ...report, where: screenOf(screen) });
    return ACCEPTED;
  }

  @Post('screens')
  @NotAudited()
  @HttpCode(202)
  @ApiOperation({ summary: 'A screen was opened' })
  reportScreen(@Body() view: ScreenViewDto) {
    void this.telemetry.screen(view);
    return ACCEPTED;
  }
}
