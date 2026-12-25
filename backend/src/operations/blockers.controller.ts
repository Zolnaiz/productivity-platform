/**
 * What stands in the way of the work (rules: blockers.service.ts), for whoever runs the morning meeting. Each answers
 * with the open ones, the longest standing first.
 *
 *   GET   /blockers             read them     (checkins:team)
 *   POST  /blockers             record one    (checkins:team)
 *   PATCH /blockers/:id/clear   it is gone    (checkins:team)
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { BlockersService } from './blockers.service';
import { CreateBlockerDto } from './dto/blockers.dto';
import { OperationsAuthGuard } from './guards/operations-auth.guard';

@ApiTags('blockers')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('blockers')
export class BlockersController {
  constructor(private readonly blockers: BlockersService) {}

  @Get()
  @RequirePermission('checkins:team')
  @ApiOperation({ summary: 'What stands in the way now, the longest standing first' })
  list(@Request() req) {
    return this.blockers.list(req.user);
  }

  @Post()
  @RequirePermission('checkins:team')
  @ApiOperation({ summary: 'Record something that stands in the way' })
  add(@Body() body: CreateBlockerDto, @Request() req) {
    return this.blockers.add(body, req.user);
  }

  @Patch(':id/clear')
  @RequirePermission('checkins:team')
  @ApiOperation({ summary: 'It no longer stands in the way' })
  clear(@Param('id', new ParseUUIDPipe()) id: string, @Request() req) {
    return this.blockers.clear(id, req.user);
  }
}
