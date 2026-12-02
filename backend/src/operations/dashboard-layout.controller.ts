import { Body, Controller, Get, Put, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { DashboardLayoutService } from './dashboard-layout.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';

/**
 * My home page layout (PLAN_V2 M10). Like the inbox, it takes no user id: it is always the caller's own. Everybody
 * who has a home page (notifications:read, every role) may arrange theirs.
 */
@ApiTags('dashboard')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('dashboard/layout')
export class DashboardLayoutController {
  constructor(private readonly layouts: DashboardLayoutService) {}

  @Get()
  @RequirePermission('notifications:read')
  @ApiOperation({ summary: 'My home page widgets, in my order, with which are hidden' })
  mine(@Request() req) {
    return this.layouts.mine(req.user);
  }

  @Put()
  @RequirePermission('notifications:read')
  @ApiOperation({ summary: 'Save my home page widgets: order and hidden' })
  save(@Body() body: { widgets?: unknown }, @Request() req) {
    return this.layouts.save(body?.widgets, req.user);
  }
}
