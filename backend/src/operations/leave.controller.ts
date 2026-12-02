import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { LeaveService } from './leave.service';

/**
 * Leave (PLAN_V2 M12). Everybody may record their own (notifications:read is every role); recording it for somebody
 * else, and seeing why somebody is away, is for managers - LeaveService decides that per request.
 */
@ApiTags('leave')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('leave')
export class LeaveController {
  constructor(private readonly leave: LeaveService) {}

  @Get()
  @RequirePermission('notifications:read')
  @ApiOperation({ summary: 'Leave in a period: mine, one person’s or everybody’s (userId=all, for planners)' })
  list(@Query() query: { userId?: string; from?: string; to?: string }, @Request() req) {
    return this.leave.list(query ?? {}, req.user);
  }

  @Post()
  @RequirePermission('notifications:read')
  @ApiOperation({ summary: 'Record leave: my own, or for somebody else as a manager' })
  create(@Body() body: Record<string, unknown>, @Request() req) {
    return this.leave.create(body ?? {}, req.user);
  }

  @Delete(':id')
  @RequirePermission('notifications:read')
  remove(@Param('id', ParseUUIDPipe) id: string, @Request() req) {
    return this.leave.remove(id, req.user);
  }
}
