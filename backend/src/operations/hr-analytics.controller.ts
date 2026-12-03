/**
 * HR analytics (PLAN_V2 M10). Aggregation: hr-analytics.ts; gathering: HrAnalyticsService.
 *
 *   GET /analytics/hr?period=2026-11      the organisation's people figures (counts and averages only)  (workload:read)
 *   GET /analytics/hr.csv?period=2026-11  the same as a CSV file                                       (workload:read)
 */
import { Controller, Get, Query, Request, Res, UseGuards } from '@nestjs/common';
import { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { HrAnalyticsService } from './hr-analytics.service';

@ApiTags('analytics')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller('analytics')
export class HrAnalyticsController {
  constructor(private readonly analytics: HrAnalyticsService) {}

  @Get('hr')
  @RequirePermission('workload:read')
  @ApiOperation({ summary: 'Levels, grades, KPI by department, training needs, promotion, credits, retention, feeling' })
  overview(@Query('period') period: string, @Request() req) {
    return this.analytics.overview(String(period), req.user);
  }

  /** Sent as the file itself, not inside the JSON envelope the other routes use (as attachments' files are). */
  @Get('hr.csv')
  @RequirePermission('workload:read')
  async csv(@Query('period') period: string, @Request() req, @Res() response: Response) {
    const body = await this.analytics.csv(String(period), req.user);
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', `attachment; filename="hr-analytics-${String(period).replace(/[^0-9Q-]/g, '')}.csv"`);
    response.send(`﻿${body}`);
  }
}
