/**
 * The personal calendar (PLAN_V2 M3): GET /calendar/mine?from=&to= - my tasks, directives, development goals and pins
 * with a date in the range (default: today and the next month). Merging: my-calendar.ts.
 */
import { Controller, Get, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { MyCalendarService } from './my-calendar.service';

@ApiTags('calendar')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('calendar')
export class MyCalendarController {
  constructor(private readonly calendar: MyCalendarService) {}

  @Get('mine')
  @RequirePermission('tasks:read')
  @ApiOperation({ summary: 'Everything dated that is mine: tasks, directives, development goals, pins' })
  mine(@Query('from') from: string | undefined, @Query('to') to: string | undefined, @Request() req) {
    return this.calendar.mine(from, to, req.user);
  }
}
