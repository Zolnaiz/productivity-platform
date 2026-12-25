/**
 * Main operations routes: summary, projects, tasks, work logs, time entries, 5S (zones, red tags, layouts,
 * guidelines), audits and departments. Every route names its permission; all work goes to OperationsService.
 */
import { EXPECTED_HEADER, parseExpected } from '../shared/concurrency/expected';
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OperationsService } from './operations.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import {
  CreateAssessmentResponseDto,
  CreateAssessmentTemplateDto,
  CreateAuditRunDto,
  CreateDepartmentDto,
  KeepLayoutVersionDto,
  SaveFiveSGuidelineContentDto,
  SaveFiveSGuidelineRecordsDto,
  UpdateDepartmentDto,
  CreateAuditTemplateDto,
  CreateDailyGoalDto,
  CreateExpenseDto,
  CreateProjectDto,
  CreateDayLogDto,
  CreateOwnTaskDto,
  CreateTaskDto,
  CreateTimeEntryDto,
  CreateWorkLogDto,
  UpdateAssessmentResponseDto,
  UpdateAssessmentTemplateDto,
  UpdateDailyGoalDto,
  UpdateExpenseDto,
  CreateFiveSLayoutDto,
  CreateRedTagDto,
  UpsertFiveSLayoutDto,
  UpdateProjectDto,
  UpdateTaskDto,
} from './dto/operations.dto';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';

@ApiTags('operations')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller()
export class OperationsController {
  constructor(private readonly operationsService: OperationsService) {}

  private toTimeEntryPayload(body: CreateTimeEntryDto) {
    return {
      ...body,
      startedAt: body.startedAt ? new Date(body.startedAt) : undefined,
      endedAt: body.endedAt ? new Date(body.endedAt) : undefined,
    };
  }

  private toAssessmentResponsePayload(body: CreateAssessmentResponseDto | UpdateAssessmentResponseDto) {
    return {
      ...body,
      submittedAt: body.submittedAt ? new Date(body.submittedAt) : undefined,
    };
  }

  @Get('operations/summary')
  @RequirePermission('reports:read')
  summary(@Request() req) {
    return this.operationsService.dashboardSummary(req.user);
  }

  @Get('operations/improvement-verification')
  @RequirePermission('reports:read')
  @ApiOperation({ summary: 'Audit-raised fixes and whether the next audit of the area confirmed them' })
  improvementVerification(@Request() req) {
    return this.operationsService.improvementVerification(req.user);
  }

  @Get('projects')
  @RequirePermission('projects:read')
  findProjects(@Request() req) {
    return this.operationsService.findProjects(req.user);
  }

  @Post('projects')
  @RequirePermission('projects:create')
  createProject(@Body() body: CreateProjectDto, @Request() req) {
    return this.operationsService.createProject(body, req.user);
  }

  @Patch('projects/:id')
  @RequirePermission('projects:update')
  updateProject(@Param('id') id: string, @Body() body: UpdateProjectDto, @Request() req) {
    return this.operationsService.updateProject(id, body, req.user);
  }

  @Delete('projects/:id')
  @RequirePermission('projects:delete')
  removeProject(@Param('id') id: string, @Request() req) {
    return this.operationsService.removeProject(id, req.user);
  }

  /**
   * Taking back work raised by mistake.
   *
   * `tasks:delete` has been a manager's permission all along, with no route
   * behind it: a task typed twice or raised against the wrong area stayed on
   * the board for good. Soft, like a project: the row keeps what happened.
   */
  @Delete('tasks/:id')
  @RequirePermission('tasks:delete')
  removeTask(@Param('id') id: string, @Request() req) {
    return this.operationsService.removeTask(id, req.user);
  }

  @Get('tasks')
  @RequirePermission('tasks:read')
  findTasks(@Query('projectId') projectId: string | undefined, @Request() req) {
    return this.operationsService.findTasks(req.user, projectId);
  }

  @Post('tasks')
  @RequirePermission('tasks:create')
  createTask(@Body() body: CreateTaskDto, @Request() req) {
    return this.operationsService.createTask(body, req.user);
  }

  /** Work somebody puts on their own list; giving it to anybody else is `POST /tasks`. */
  @Post('tasks/mine')
  @RequirePermission('tasks:create-own')
  createOwnTask(@Body() body: CreateOwnTaskDto, @Request() req) {
    return this.operationsService.createOwnTask(body.title, req.user);
  }

  /** Takes back a line from one's own list. Only what the person added themselves: given work is not theirs to drop. */
  @Delete('tasks/mine/:id')
  @RequirePermission('tasks:create-own')
  removeOwnTask(@Param('id') id: string, @Request() req) {
    return this.operationsService.removeOwnTask(id, req.user);
  }

  @Patch('tasks/:id')
  @RequirePermission('tasks:update')
  updateTask(@Param('id') id: string, @Body() body: UpdateTaskDto, @Request() req) {
    // A client that may be behind (a change kept offline) says what it saw: shared/concurrency/expected.ts.
    return this.operationsService.updateTask(id, body, req.user, parseExpected(req.headers?.[EXPECTED_HEADER]));
  }

  @Post('tasks/:id/sign-off')
  @RequirePermission('fixes:signoff')
  @ApiOperation({ summary: 'A manager confirms a finished audit-raised fix was done properly' })
  signOffFix(@Param('id') id: string, @Request() req) {
    return this.operationsService.signOffFix(id, req.user);
  }

  @Get('work-logs')
  @RequirePermission('worklogs:read')
  findWorkLogs(@Request() req) {
    return this.operationsService.findWorkLogs(req.user);
  }

  @Post('work-logs')
  @RequirePermission('worklogs:create')
  createWorkLog(@Body() body: CreateWorkLogDto, @Request() req) {
    return this.operationsService.createWorkLog(body, req.user);
  }

  /** Save a daily narrative and its measured time as one record. */
  @Post('work-logs/daily')
  @RequirePermission('worklogs:create')
  createDailyWorkLog(@Body() body: CreateWorkLogDto, @Request() req) {
    return this.operationsService.createDailyWorkLog(body, req.user);
  }

  /** A whole day at once - the finished tasks with their hours, and the rest - saved together or not at all. */
  @Post('work-logs/day')
  @RequirePermission('worklogs:create')
  createDayLog(@Body() body: CreateDayLogDto, @Request() req) {
    return this.operationsService.createDayLog(body, req.user);
  }

  @Get('time-entries')
  @RequirePermission('time:read')
  findTimeEntries(@Request() req) {
    return this.operationsService.findTimeEntries(req.user);
  }

  @Post('time-entries')
  @RequirePermission('time:create')
  createTimeEntry(@Body() body: CreateTimeEntryDto, @Request() req) {
    return this.operationsService.createTimeEntry(this.toTimeEntryPayload(body), req.user);
  }

  @Get('daily-goals')
  @RequirePermission('goals:read')
  findDailyGoals(@Request() req, @Query('date') date?: string) {
    return this.operationsService.findDailyGoals(req.user, date);
  }

  @Post('daily-goals')
  @RequirePermission('goals:create')
  createDailyGoal(@Body() body: CreateDailyGoalDto, @Request() req) {
    return this.operationsService.createDailyGoal(body, req.user);
  }

  @Patch('daily-goals/:id')
  @RequirePermission('goals:update')
  updateDailyGoal(@Param('id') id: string, @Body() body: UpdateDailyGoalDto, @Request() req) {
    return this.operationsService.updateDailyGoal(id, body, req.user);
  }

  /**
   * Every plan the organization has — one per floor of one per building.
   *
   * The singular routes below stay: they mean "the organization's plan", which
   * is what a client written before there were several means by it, and what a
   * workspace with one floor still means by it.
   */
  @Get('five-s-layouts')
  @RequirePermission('zones:read')
  findFiveSLayouts(@Request() req) {
    return this.operationsService.findFiveSLayouts(req.user);
  }

  /** Every room with 5S zones in it, read per square metre of its floor, worst first (five-s-rooms.ts). */
  @Get('five-s-rooms')
  @RequirePermission('zones:read')
  findFiveSRooms(@Request() req) {
    return this.operationsService.findFiveSRooms(req.user);
  }

  /** How every area has been scoring and the fix still open on it, for the areas page (area-standing.ts). */
  @Get('five-s-areas')
  @RequirePermission('audits:read')
  findAreaStanding(@Request() req) {
    return this.operationsService.findAreaStanding(req.user);
  }

  /** Whether an area is already being put right, by whom and by when: what the end of a check on the phone offers. */
  @Get('five-s-areas/:zoneId/open-fix')
  @RequirePermission('audits:create')
  openFixOf(@Param('zoneId') zoneId: string, @Request() req) {
    return this.operationsService.openFixOf(zoneId, req.user);
  }

  @Post('five-s-layouts')
  @RequirePermission('zones:create')
  createFiveSLayout(@Body() body: CreateFiveSLayoutDto, @Request() req) {
    return this.operationsService.createFiveSLayout(body, req.user);
  }

  @Patch('five-s-layouts/:id')
  @RequirePermission('zones:update')
  updateFiveSLayoutById(@Param('id') id: string, @Body() body: UpsertFiveSLayoutDto, @Request() req) {
    return this.operationsService.upsertFiveSLayout(body, req.user, id, body.baseUpdatedAt, body.changes);
  }

  /*
    What the plan looked like on a given day. A score three months old means
    nothing against a drawing that has changed since, and the plan is a living
    document.
  */
  @Get('five-s-layouts/:id/versions')
  @RequirePermission('zones:read')
  findLayoutVersions(@Param('id') id: string, @Request() req) {
    return this.operationsService.findLayoutVersions(id, req.user);
  }

  @Post('five-s-layouts/:id/versions')
  @RequirePermission('zones:update')
  keepLayoutVersion(@Param('id') id: string, @Body() body: KeepLayoutVersionDto, @Request() req) {
    return this.operationsService.keepLayoutVersionNow(id, body.label, req.user);
  }

  @Post('five-s-layouts/:id/versions/:versionId/restore')
  @RequirePermission('zones:update')
  restoreLayoutVersion(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Request() req,
  ) {
    return this.operationsService.restoreLayoutVersion(id, versionId, req.user);
  }

  @Delete('five-s-layouts/:id')
  @RequirePermission('zones:delete')
  deleteFiveSLayout(@Param('id') id: string, @Request() req) {
    return this.operationsService.deleteFiveSLayout(id, req.user);
  }

  /**
   * Raising a red tag from the floor.
   *
   * Its own route and its own permission rather than a plan update, so the
   * person who finds the clutter can say so without being able to redraw the
   * building.
   */
  @Post('five-s-layouts/:planId/zones/:zoneId/red-tags')
  @RequirePermission('redtags:create')
  addRedTag(
    @Param('planId') planId: string,
    @Param('zoneId') zoneId: string,
    @Body() body: CreateRedTagDto,
    @Request() req,
  ) {
    return this.operationsService.addRedTag(planId, zoneId, body, req.user);
  }

  /**
   * Marking an area cleaned, from wherever it was cleaned.
   *
   * No body: there is nothing to say beyond that it happened, and a route
   * that takes nothing cannot be used to write anything else.
   */
  @Post('five-s-layouts/:planId/zones/:zoneId/cleaned')
  @RequirePermission('zones:clean')
  markZoneCleaned(@Param('planId') planId: string, @Param('zoneId') zoneId: string, @Request() req) {
    return this.operationsService.markZoneCleaned(planId, zoneId, req.user);
  }

  @Get('five-s-layout')
  @RequirePermission('zones:read')
  findFiveSLayout(@Request() req, @Query('id') id?: string) {
    return this.operationsService.findFiveSLayout(req.user, id);
  }

  @Patch('five-s-layout')
  @RequirePermission('zones:update')
  updateFiveSLayout(@Body() body: UpsertFiveSLayoutDto, @Request() req) {
    return this.operationsService.upsertFiveSLayout(body, req.user, undefined, body.baseUpdatedAt, body.changes);
  }

  @Get('audit-templates')
  @RequirePermission('templates:read')
  findAuditTemplates(@Request() req) {
    return this.operationsService.findAuditTemplates(req.user);
  }

  @Post('audit-templates')
  @RequirePermission('templates:create')
  createAuditTemplate(@Body() body: CreateAuditTemplateDto, @Request() req) {
    return this.operationsService.createAuditTemplate(body, req.user);
  }

  /*
    Departments: the shape of the organization. Everybody reads it, because a
    page that cannot name the department answerable for an area is a worse
    answer than one that can; changing it is an administrator's job.
  */
  @Get('departments')
  @RequirePermission('departments:read')
  findDepartments(@Request() req) {
    return this.operationsService.findDepartments(req.user);
  }

  @Post('departments')
  @RequirePermission('departments:create')
  createDepartment(@Body() body: CreateDepartmentDto, @Request() req) {
    return this.operationsService.createDepartment(body, req.user);
  }

  @Patch('departments/:id')
  @RequirePermission('departments:update')
  updateDepartment(@Param('id') id: string, @Body() body: UpdateDepartmentDto, @Request() req) {
    return this.operationsService.updateDepartment(id, body, req.user);
  }

  @Delete('departments/:id')
  @RequirePermission('departments:delete')
  removeDepartment(@Param('id') id: string, @Request() req) {
    return this.operationsService.removeDepartment(id, req.user);
  }

  /*
    The 5S register: the standard an organization works to, and what its people
    have filled in against it. Kept in the browser that typed it until now,
    which made a programme's memory somebody's laptop.
  */
  @Get('five-s-guidelines')
  @RequirePermission('guidelines:read')
  findFiveSGuideline(@Request() req) {
    return this.operationsService.findFiveSGuideline(req.user);
  }

  @Patch('five-s-guidelines')
  @RequirePermission('guidelines:update')
  saveFiveSGuidelineRecords(@Body() body: SaveFiveSGuidelineRecordsDto, @Request() req) {
    return this.operationsService.saveFiveSGuidelineRecords(body.records, req.user, body.baseUpdatedAt);
  }

  /**
   * The standard itself, which only an administrator rewrites.
   *
   * Separate from the records route on purpose: one is what an organization
   * is judged against and the other is what its people filled in today.
   */
  @Patch('five-s-guidelines/content')
  @RequirePermission('guidelines:manage')
  saveFiveSGuidelineContent(@Body() body: SaveFiveSGuidelineContentDto, @Request() req) {
    return this.operationsService.saveFiveSGuidelineContent(body.content, req.user);
  }

  @Get('audit-runs')
  @RequirePermission('audits:read')
  findAuditRuns(@Request() req, @Query('zoneId') zoneId?: string) {
    return this.operationsService.findAuditRuns(req.user, zoneId);
  }

  @Post('audit-runs')
  @RequirePermission('audits:create')
  createAuditRun(@Body() body: CreateAuditRunDto, @Request() req) {
    return this.operationsService.createAuditRun(body, req.user);
  }

  /**
   * Chasing a failing run that raised no work, or raised it long ago.
   *
   * Recording a run already raises its own follow-up, so this is for the runs
   * that predate that and for an area that has not improved. `tasks:create`
   * rather than `audits:create`: walking a checklist is open to the floor,
   * deciding that somebody is given work is not.
   */
  @Post('audit-runs/:id/follow-up')
  @RequirePermission('tasks:create')
  raiseAuditFollowUp(@Param('id') id: string, @Request() req) {
    return this.operationsService.raiseAuditFollowUp(id, req.user);
  }

  @Get('assessment-templates')
  @RequirePermission('templates:read')
  findAssessmentTemplates(@Request() req) {
    return this.operationsService.findAssessmentTemplates(req.user);
  }

  @Post('assessment-templates')
  @RequirePermission('templates:create')
  createAssessmentTemplate(@Body() body: CreateAssessmentTemplateDto, @Request() req) {
    return this.operationsService.createAssessmentTemplate(body, req.user);
  }

  @Patch('assessment-templates/:id')
  @RequirePermission('templates:update')
  updateAssessmentTemplate(@Param('id') id: string, @Body() body: UpdateAssessmentTemplateDto, @Request() req) {
    return this.operationsService.updateAssessmentTemplate(id, body, req.user);
  }

  @Get('assessment-responses')
  @RequirePermission('audits:read')
  findAssessmentResponses(@Request() req) {
    return this.operationsService.findAssessmentResponses(req.user);
  }

  @Post('assessment-responses')
  @RequirePermission('audits:create')
  createAssessmentResponse(@Body() body: CreateAssessmentResponseDto, @Request() req) {
    return this.operationsService.createAssessmentResponse(this.toAssessmentResponsePayload(body), req.user);
  }

  @Patch('assessment-responses/:id')
  @RequirePermission('audits:update')
  updateAssessmentResponse(@Param('id') id: string, @Body() body: UpdateAssessmentResponseDto, @Request() req) {
    return this.operationsService.updateAssessmentResponse(id, this.toAssessmentResponsePayload(body), req.user);
  }

  @Get('expenses')
  @RequirePermission('expenses:read')
  findExpenses(@Request() req) {
    return this.operationsService.findExpenses(req.user);
  }

  @Post('expenses')
  @RequirePermission('expenses:create')
  createExpense(@Body() body: CreateExpenseDto, @Request() req) {
    return this.operationsService.createExpense(body, req.user);
  }

  @Patch('expenses/:id')
  @RequirePermission('expenses:update')
  updateExpense(@Param('id') id: string, @Body() body: UpdateExpenseDto, @Request() req) {
    return this.operationsService.updateExpense(id, body, req.user);
  }
}
