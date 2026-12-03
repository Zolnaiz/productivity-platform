/**
 * Report routes: monthly report and summary, weekly measurements (K1-K6 per week), period report, month close, and
 * K5 (time spent preparing the report: GET/PUT /operations/report-prep, DELETE /operations/report-prep/:id).
 */
import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { ReportArchiveService } from './report-archive.service';
import { CloseMonthDto, ReopenMonthDto } from './dto/operations.dto';
import { DraftSummaryDto, SaveSummaryDto } from './dto/monthly-summary.dto';
import { MonthlySummaryService } from './monthly-summary.service';
import { PrepInput } from './report-prep';
import { ReportPrepService } from './report-prep.service';

const isMonth = (value?: string): value is string => typeof value === 'string' && /^\d{4}-\d{2}$/.test(value);

/**
 * The monthly report, and the archive of closed months.
 *
 * A closed month is a resource of its own — created, listed, removed — so the
 * audit trail records which month was closed or reopened and by whom, the
 * way it records everything else.
 */
@ApiTags('operations')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller()
export class ReportsController {
  constructor(
    private readonly archive: ReportArchiveService,
    private readonly summaries: MonthlySummaryService,
    private readonly prep: ReportPrepService,
  ) {}

  /** K5: the organisation's mean preparation time by method, and my own times (`from`, `to`: YYYY-MM). */
  @Get('operations/report-prep')
  @RequirePermission('reports:read')
  reportPrep(@Request() req, @Query('from') from?: string, @Query('to') to?: string) {
    return this.prep.overview({ from, to }, req.user);
  }

  /** K5: how long I took to prepare one month's report, by hand (the baseline) or with the system. */
  @Put('operations/report-prep')
  @RequirePermission('reports:close')
  saveReportPrep(@Request() req, @Body() body: PrepInput) {
    return this.prep.save(body ?? {}, req.user);
  }

  @Delete('operations/report-prep/:id')
  @RequirePermission('reports:close')
  removeReportPrep(@Request() req, @Param('id', ParseUUIDPipe) id: string) {
    return this.prep.remove(id, req.user);
  }

  @Get('operations/monthly-summary')
  @RequirePermission('reports:read')
  monthlySummary(@Request() req, @Query('month') month?: string) {
    if (!isMonth(month)) throw new BadRequestException('month must be YYYY-MM');
    return this.summaries.find(req.user, month);
  }

  /** Asks Claude for a draft of the month's summary. */
  @Post('operations/monthly-summary/draft')
  @RequirePermission('reports:close')
  draftSummary(@Request() req, @Body() body: DraftSummaryDto) {
    return this.summaries.draft(req.user, body.month, body.language ?? 'mn');
  }

  @Put('operations/monthly-summary')
  @RequirePermission('reports:close')
  saveSummary(@Request() req, @Body() body: SaveSummaryDto) {
    return this.summaries.save(req.user, body.month, body.text, body.approve ?? false);
  }

  @Get('operations/monthly-report')
  @RequirePermission('reports:read')
  monthlyReport(@Request() req, @Query('month') month?: string) {
    return this.archive.monthlyReport(req.user, month);
  }

  /**
   * K1-K6 week by week, for the pilot's before-and-after comparison: `from`
   * and `to` are days, YYYY-MM-DD, at most 26 weeks apart.
   */
  @Get('operations/weekly-measurements')
  @RequirePermission('reports:read')
  weeklyMeasurements(@Request() req, @Query('from') from: string, @Query('to') to: string) {
    return this.archive.weeklyMeasurements(req.user, from, to);
  }

  /** A half-year or a year: `from` and `to` are months, YYYY-MM, at most twelve apart. */
  @Get('operations/period-report')
  @RequirePermission('reports:read')
  periodReport(@Request() req, @Query('from') from: string, @Query('to') to: string) {
    return this.archive.periodReport(req.user, from, to);
  }

  @Get('operations/monthly-closes')
  @RequirePermission('reports:read')
  listClosed(@Request() req) {
    return this.archive.listClosed(req.user);
  }

  @Post('operations/monthly-closes')
  @RequirePermission('reports:close')
  closeMonth(@Request() req, @Body() body: CloseMonthDto) {
    return this.archive.closeMonth(req.user, body.month);
  }

  /**
   * `id` is the month, YYYY-MM, so the audit trail names it. A reason is
   * required: a report that changes after it was handed in has to say why.
   */
  @Post('operations/monthly-closes/:id/reopen')
  @RequirePermission('reports:reopen')
  reopenMonth(@Request() req, @Param('id') month: string, @Body() body: ReopenMonthDto) {
    return this.archive.reopenMonth(req.user, month, body.reason);
  }

  /** Every closed version of the month, who reopened it and why, and the month now. */
  @Get('operations/monthly-closes/:id/history')
  @RequirePermission('reports:read')
  monthHistory(@Request() req, @Param('id') month: string) {
    return this.archive.monthHistory(req.user, month);
  }
}
