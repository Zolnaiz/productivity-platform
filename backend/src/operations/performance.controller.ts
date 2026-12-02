/**
 * Performance (PLAN_V2 M6). Rules: performance.ts; flow: PerformanceService. `userId` may be left out for oneself;
 * somebody else's needs people:update, which the service checks.
 *
 *   GET   /performance/kpis?period=&userId=           scorecard: KPIs, actuals, score, suggested rating   (people:read)
 *   POST  /performance/kpis/:userId {…kpi}            add a KPI                                          (people:update)
 *   PATCH /performance/kpis/item/:id {actual|milestones|verified|remove}   change one                   (people:read)
 *   GET   /performance/reviews?period=&userId=        the review, its scorecard and 360° feedback        (people:read)
 *   PUT   /performance/reviews/:userId/:period {…}    write the current step; {submit: true} moves it on (people:read)
 *   POST  /performance/reviews/:period/acknowledge     the person read it; comment, object             (people:read)
 *   PUT   /performance/feedback/:userId/:period        a 360° answer about somebody                     (people:read)
 */
import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { PerformanceService } from './performance.service';

const uuid = new ParseUUIDPipe();
const optionalUser = (userId?: string) => (userId && /^[0-9a-fA-F-]{36}$/.test(userId) ? userId : undefined);

@ApiTags('performance')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('performance')
export class PerformanceController {
  constructor(private readonly performance: PerformanceService) {}

  @Get('kpis')
  @RequirePermission('people:read')
  @ApiOperation({ summary: 'A person’s KPIs for a period, with actuals counted from the records where possible' })
  scorecard(@Query('period') period: string, @Query('userId') userId: string | undefined, @Request() req) {
    return this.performance.scorecard(optionalUser(userId), String(period), req.user);
  }

  @Post('kpis/:userId')
  @RequirePermission('people:update')
  addKpi(@Param('userId', uuid) userId: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.performance.addKpi(userId, body ?? {}, req.user);
  }

  @Patch('kpis/item/:id')
  @RequirePermission('people:read')
  updateKpi(@Param('id', uuid) id: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.performance.updateKpi(id, body ?? {}, req.user);
  }

  @Get('reviews')
  @RequirePermission('people:read')
  review(@Query('period') period: string, @Query('userId') userId: string | undefined, @Request() req) {
    return this.performance.review(optionalUser(userId), String(period), req.user);
  }

  @Put('reviews/:userId/:period')
  @RequirePermission('people:read')
  writeReview(@Param('userId', uuid) userId: string, @Param('period') period: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.performance.writeReview(userId, period, body ?? {}, req.user);
  }

  @Post('reviews/:period/acknowledge')
  @RequirePermission('people:read')
  acknowledge(@Param('period') period: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.performance.acknowledge(period, body ?? {}, req.user);
  }

  @Put('feedback/:userId/:period')
  @RequirePermission('people:read')
  giveFeedback(@Param('userId', uuid) userId: string, @Param('period') period: string, @Body() body: Record<string, unknown>, @Request() req) {
    return this.performance.giveFeedback(userId, period, body ?? {}, req.user);
  }
}
