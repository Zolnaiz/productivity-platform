/**
 * GET/PUT /checkins/mine: the signed-in person's weekly check-in (K6). GET /checkins and POST /checkins/remind are
 * the team's, for whoever runs the work.
 */
import { BadRequestException, Body, Controller, Get, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { CheckinsService } from './checkins.service';
import { RemindCheckinDto, SaveCheckinDto } from './dto/checkins.dto';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { isCalendarDay } from '../shared/dates/calendar-day';

/** A real calendar day, YYYY-MM-DD (shared/dates/calendar-day.ts). */
const isDay = isCalendarDay;

@ApiTags('checkins')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('checkins')
export class CheckinsController {
  constructor(private readonly checkins: CheckinsService) {}

  @Get('mine')
  @RequirePermission('checkins:write')
  @ApiOperation({ summary: 'My check-in for the week a day falls in' })
  findMine(@Query('week') week: string, @Request() req) {
    if (!isDay(week)) throw new BadRequestException('week must be a day, YYYY-MM-DD');
    return this.checkins.findMine(week, req.user);
  }

  @Put('mine')
  @RequirePermission('checkins:write')
  @ApiOperation({ summary: 'Write or update my check-in for a week' })
  saveMine(@Body() body: SaveCheckinDto, @Request() req) {
    return this.checkins.saveMine(body, req.user);
  }

  /** The organisation's average feeling this week, from three answers up (PLAN_V2 M12; people.ts). */
  @Get('feeling')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'The average feeling of the week, or null below three answers' })
  averageFeeling(@Query('week') week: string, @Request() req) {
    if (!isDay(week)) throw new BadRequestException('week must be a day, YYYY-MM-DD');
    return this.checkins.averageFeeling(week, req.user);
  }

  /** «Сануулах» on the monthly report (web components/reports/MonthWatch.tsx). */
  @Post('remind')
  @RequirePermission('checkins:team')
  @ApiOperation({ summary: 'Remind everybody who has not written the week’s check-in' })
  remind(@Body() body: RemindCheckinDto, @Request() req) {
    return this.checkins.remind(body.week, req.user);
  }

  @Get()
  @RequirePermission('checkins:team')
  @ApiOperation({ summary: 'Everybody’s check-ins for a week' })
  findTeam(@Query('week') week: string, @Request() req) {
    if (!isDay(week)) throw new BadRequestException('week must be a day, YYYY-MM-DD');
    return this.checkins.findTeam(week, req.user);
  }
}
