/**
 * Career (PLAN_V2 M7). Rules: career.ts; flow: CareerService.
 *
 *   GET  /career?userId=            target, checklist, ready, waiting request (own; anybody's for people:update)  (people:read)
 *   PUT  /career/target {position}  choose (or clear, null) the position one aims for                              (people:read)
 *   POST /career/apply {reason}     send the promotion request, when everything is met                             (people:read)
 */
import { Body, Controller, Get, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { CareerService } from './career.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';

@ApiTags('career')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('career')
export class CareerController {
  constructor(private readonly career: CareerService) {}

  @Get()
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'The position one aims for and each of its requirements, met or not' })
  get(@Query('userId') userId: string | undefined, @Request() req) {
    return this.career.career(userId && /^[0-9a-fA-F-]{36}$/.test(userId) ? userId : undefined, req.user);
  }

  @Put('target')
  @RequirePermission('people:read')
  setTarget(@Body() body: { position?: unknown }, @Request() req) {
    return this.career.setTarget(body?.position ?? null, req.user);
  }

  @Post('apply')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'Ask for the promotion, once every requirement is met' })
  apply(@Body() body: { reason?: unknown }, @Request() req) {
    return this.career.apply(body?.reason, req.user);
  }
}
