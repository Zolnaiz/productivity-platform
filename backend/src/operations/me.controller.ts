/**
 * Routes for monitoring and evaluation (me.service.ts). Reading the framework and the productivity accounts, typing
 * a month's values and outputs, and trying a what-if are a line manager's (reports:close, the same people who sign
 * off a month); deciding what the organisation measures - pillars, indicators, its sector - is an administrator's
 * (org:update).
 */
import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { MeService } from './me.service';

@ApiTags('monitoring-evaluation')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('monitoring')
export class MeController {
  constructor(private readonly me: MeService) {}

  @Get()
  @RequirePermission('reports:close')
  @ApiOperation({ summary: 'Pillars and indicators with their series, readings, forecasts and composite index' })
  framework(@Request() req, @Query('from') from?: string, @Query('to') to?: string) {
    return this.me.framework(req.user, { from, to });
  }

  @Get('productivity')
  @RequirePermission('reports:close')
  @ApiOperation({ summary: 'Output per hour and per person by department and month, with the national sector benchmark' })
  productivity(@Request() req, @Query('from') from?: string, @Query('to') to?: string) {
    return this.me.productivity(req.user, { from, to });
  }

  @Put('outputs/:departmentId/:period')
  @RequirePermission('reports:close')
  @ApiOperation({ summary: 'A department’s output (and payroll) for a month' })
  saveOutput(@Param('departmentId') departmentId: string, @Param('period') period: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.me.saveOutput(req.user, departmentId, period, body ?? {});
  }

  @Delete('outputs/:departmentId/:period')
  @RequirePermission('reports:close')
  removeOutput(@Param('departmentId') departmentId: string, @Param('period') period: string, @Request() req) {
    return this.me.removeOutput(req.user, departmentId, period);
  }

  @Put('sector')
  @RequirePermission('org:update')
  @ApiOperation({ summary: 'The ISIC section the organisation compares its productivity with' })
  setSector(@Body() body: Record<string, unknown>, @Request() req) {
    return this.me.setSector(req.user, body ?? {});
  }

  @Post('pillars')
  @RequirePermission('org:update')
  createPillar(@Body() body: Record<string, unknown>, @Request() req) {
    return this.me.createPillar(req.user, body ?? {});
  }

  @Patch('pillars/:id')
  @RequirePermission('org:update')
  updatePillar(@Param('id') id: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.me.updatePillar(req.user, id, body ?? {});
  }

  @Delete('pillars/:id')
  @RequirePermission('org:update')
  removePillar(@Param('id') id: string, @Request() req) {
    return this.me.removePillar(req.user, id);
  }

  @Post('indicators')
  @RequirePermission('org:update')
  createIndicator(@Body() body: Record<string, unknown>, @Request() req) {
    return this.me.createIndicator(req.user, body ?? {});
  }

  @Patch('indicators/:id')
  @RequirePermission('org:update')
  updateIndicator(@Param('id') id: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.me.updateIndicator(req.user, id, body ?? {});
  }

  @Delete('indicators/:id')
  @RequirePermission('org:update')
  removeIndicator(@Param('id') id: string, @Request() req) {
    return this.me.removeIndicator(req.user, id);
  }

  @Put('indicators/:id/values/:period')
  @RequirePermission('reports:close')
  @ApiOperation({ summary: 'A typed indicator’s value for a month' })
  saveValue(@Param('id') id: string, @Param('period') period: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.me.saveValue(req.user, id, period, body ?? {});
  }

  @Delete('indicators/:id/values/:period')
  @RequirePermission('reports:close')
  removeValue(@Param('id') id: string, @Param('period') period: string, @Request() req) {
    return this.me.removeValue(req.user, id, period);
  }

  @Post('indicators/:id/simulate')
  @RequirePermission('reports:close')
  @ApiOperation({ summary: 'The forecast at a chosen monthly growth beside the indicator’s own, and the difference' })
  simulate(@Param('id') id: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.me.simulate(req.user, id, body ?? {});
  }

  @Post('relationship')
  @RequirePermission('reports:close')
  @ApiOperation({ summary: 'Least squares of one indicator on up to three others, with p-values (12 months at least)' })
  relationship(@Body() body: Record<string, unknown>, @Request() req) {
    return this.me.relationship(req.user, body ?? {});
  }
}
