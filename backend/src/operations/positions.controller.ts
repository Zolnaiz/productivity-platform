/**
 * Positions as records (PLAN_V2 M1). Rules: positions.ts; flow: PositionsService.
 *
 *   GET  /positions/structure                    the tree: unit, grade, seats, holders                (people:read)
 *   PUT  /positions/place {position, departmentId,
 *        headcount, reportsTo}                   where a position sits; only the fields sent change    (org:update)
 *   GET  /positions/extras?userId=               a person's extra positions, or every open one          (people:read)
 *   POST /positions/extras {userId, position}    give somebody an extra position                        (people:update)
 *   POST /positions/extras/:id/end               end it; it is kept with its dates                      (people:update)
 *
 * A position's requirements, family, description and grade stay under /skills/positions (SkillsService).
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { PositionsService } from './positions.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@ApiTags('positions')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('positions')
export class PositionsController {
  constructor(private readonly positions: PositionsService) {}

  @Get('structure')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'Positions as a tree: unit, grade, seats and who holds each' })
  structure(@Request() req) {
    return this.positions.structure(req.user);
  }

  @Put('place')
  @RequirePermission('org:update')
  @ApiOperation({ summary: "Set a position's unit, number of seats and the position it reports to" })
  setPlace(@Body() body: Record<string, unknown>, @Request() req) {
    return this.positions.setPlace(body ?? {}, req.user);
  }

  @Get('extras')
  @RequirePermission('people:read')
  @ApiOperation({ summary: "A person's extra positions, or every open one" })
  extras(@Query('userId') userId: string | undefined, @Request() req) {
    return this.positions.listExtras(userId && UUID.test(userId) ? userId : undefined, req.user);
  }

  @Post('extras')
  @RequirePermission('people:update')
  @ApiOperation({ summary: 'Give somebody a position besides their main one' })
  addExtra(@Body() body: { userId?: unknown; position?: unknown }, @Request() req) {
    return this.positions.addExtra(body ?? {}, req.user);
  }

  @Post('extras/:id/end')
  @RequirePermission('people:update')
  @ApiOperation({ summary: 'End an extra position; it is kept with its dates' })
  endExtra(@Param('id', new ParseUUIDPipe()) id: string, @Request() req) {
    return this.positions.endExtra(id, req.user);
  }
}
