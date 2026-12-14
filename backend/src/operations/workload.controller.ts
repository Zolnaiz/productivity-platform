/**
 * For whoever assigns work (workload:read): GET /workload (each person's load and the organisation's rule),
 * GET /workload/preview (what giving one more task would do), GET /workload/suggestions (unstarted work that could
 * move from the overloaded to the free; moving it is an ordinary PATCH /tasks/:id). PUT /workload/policy sets the
 * rule (org:update). Rules in workload.ts; queries in WorkloadService.
 */
import { BadRequestException, Body, Controller, Get, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { WorkloadService } from './workload.service';
import { isCalendarDay } from '../shared/dates/calendar-day';

/** A real calendar day, YYYY-MM-DD (shared/dates/calendar-day.ts). */
const isDay = isCalendarDay;
const isId = (value: string) => /^[0-9a-fA-F-]{8,64}$/.test(value);

@ApiTags('workload')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('workload')
export class WorkloadController {
  constructor(private readonly workload: WorkloadService) {}

  @Get()
  @RequirePermission('workload:read')
  @ApiOperation({ summary: 'Each person’s open work, hours this week and load level' })
  team(@Request() req) {
    return this.workload.team(req.user);
  }

  @Get('suggestions')
  @RequirePermission('workload:read')
  @ApiOperation({ summary: 'Unstarted work that could move from somebody over capacity to somebody with room' })
  suggestions(@Request() req) {
    return this.workload.suggestions(req.user);
  }

  @Post('what-if')
  @RequirePermission('workload:read')
  @ApiOperation({ summary: 'The week as it is beside the week with work moved or capacity changed; nothing is saved' })
  whatIf(@Body() body: Record<string, unknown>, @Request() req) {
    return this.workload.whatIf(body ?? {}, req.user);
  }

  @Put('policy')
  @RequirePermission('org:update')
  @ApiOperation({ summary: 'Warn, or refuse past a limit, when work is given out' })
  setPolicy(@Body() body: Record<string, unknown>, @Request() req) {
    return this.workload.setPolicy(body ?? {}, req.user);
  }

  @Get('preview')
  @RequirePermission('workload:read')
  @ApiOperation({ summary: 'Load before and after giving one more task, with warnings, quietest person first' })
  preview(
    @Request() req,
    @Query('assigneeIds') assigneeIds?: string,
    @Query('dueDate') dueDate?: string,
    @Query('estimatedHours') estimatedHours?: string,
    @Query('taskId') taskId?: string,
  ) {
    const ids = assigneeIds ? assigneeIds.split(',').map((id) => id.trim()).filter(Boolean) : [];
    if (ids.some((id) => !isId(id)) || (taskId && !isId(taskId))) throw new BadRequestException('ids must be uuids');
    if (dueDate && !isDay(dueDate)) throw new BadRequestException('dueDate must be YYYY-MM-DD');
    const hours = estimatedHours === undefined || estimatedHours === '' ? undefined : Number(estimatedHours);
    if (hours !== undefined && (!Number.isFinite(hours) || hours < 0 || hours > 1000)) {
      throw new BadRequestException('estimatedHours must be a number of hours');
    }
    return this.workload.preview({ assigneeIds: ids, dueDate, estimatedHours: hours, taskId }, req.user);
  }
}
