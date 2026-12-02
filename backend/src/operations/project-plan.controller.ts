/**
 * A project's plan and a step's checklist (PLAN_V2 M2). Rules: project-plan.ts; loading and saving:
 * ProjectPlanService.
 *
 *   GET    /projects/:id/plan                       phases, steps, progress                  (projects:read)
 *   POST   /projects/:id/phases {name, dueDate}     add a phase at the end                   (projects:update)
 *   PATCH  /projects/:id/phases/:phaseId            rename it or change its date             (projects:update)
 *   DELETE /projects/:id/phases/:phaseId            remove it; its steps become unplaced     (projects:update)
 *   PUT    /projects/:id/plan/order                 the whole order after a drag             (projects:update)
 *   PATCH  /projects/:id/steps/:taskId              phase and/or prerequisite of a step      (projects:update)
 *
 *   GET    /tasks/:id/checklist                     the step's lines                          (tasks:read)
 *   POST   /tasks/:id/checklist {text}              add a line                                (tasks:update)
 *   PATCH  /tasks/:id/checklist/:itemId {text,done} reword or tick                            (tasks:update)
 *   DELETE /tasks/:id/checklist/:itemId             remove a line                             (tasks:update)
 * The checklist routes also check the step is the caller's own unless they manage tasks.
 */
import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Request, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { EXPECTED_HEADER, parseExpected } from '../shared/concurrency/expected';
import { RequirePermission } from '../shared/decorators/permissions.decorator';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { PlanOrder } from './project-plan';
import { PhaseInput, ProjectPlanService, StepPlacement } from './project-plan.service';

const uuid = new ParseUUIDPipe();

@ApiTags('project-plan')
@ApiBearerAuth()
@UseGuards(OperationsAuthGuard, PermissionsGuard)
@Controller()
export class ProjectPlanController {
  constructor(private readonly plans: ProjectPlanService) {}

  @Get('projects/:id/plan')
  @RequirePermission('projects:read')
  @ApiOperation({ summary: "A project's phases, steps and progress" })
  plan(@Param('id', uuid) id: string, @Request() req) {
    return this.plans.plan(id, req.user);
  }

  @Post('projects/:id/phases')
  @RequirePermission('projects:update')
  @ApiOperation({ summary: 'Add a phase at the end of the plan' })
  addPhase(@Param('id', uuid) id: string, @Body() body: PhaseInput, @Request() req) {
    return this.plans.addPhase(id, body, req.user);
  }

  @Patch('projects/:id/phases/:phaseId')
  @RequirePermission('projects:update')
  @ApiOperation({ summary: 'Rename a phase or change its date' })
  updatePhase(
    @Param('id', uuid) id: string,
    @Param('phaseId', uuid) phaseId: string,
    @Body() body: PhaseInput,
    @Request() req,
  ) {
    return this.plans.updatePhase(id, phaseId, body, req.user);
  }

  @Delete('projects/:id/phases/:phaseId')
  @RequirePermission('projects:update')
  @ApiOperation({ summary: 'Remove a phase; its steps stay in the project without a phase' })
  removePhase(@Param('id', uuid) id: string, @Param('phaseId', uuid) phaseId: string, @Request() req) {
    return this.plans.removePhase(id, phaseId, req.user);
  }

  @Put('projects/:id/plan/order')
  @RequirePermission('projects:update')
  @ApiOperation({ summary: 'Save the order of phases and steps after a drag' })
  reorder(@Param('id', uuid) id: string, @Body() body: PlanOrder, @Request() req) {
    return this.plans.reorder(id, body, req.user);
  }

  @Patch('projects/:id/steps/:taskId')
  @RequirePermission('projects:update')
  @ApiOperation({ summary: 'Move a step to a phase or make it wait for another step' })
  placeStep(
    @Param('id', uuid) id: string,
    @Param('taskId', uuid) taskId: string,
    @Body() body: StepPlacement,
    @Request() req,
  ) {
    return this.plans.placeStep(id, taskId, body ?? {}, req.user);
  }

  @Get('tasks/:id/checklist')
  @RequirePermission('tasks:read')
  @ApiOperation({ summary: "A step's checklist" })
  checklist(@Param('id', uuid) id: string, @Request() req) {
    return this.plans.checklistOf(id, req.user);
  }

  @Post('tasks/:id/checklist')
  @RequirePermission('tasks:update')
  @ApiOperation({ summary: 'Add a checklist line' })
  addLine(@Param('id', uuid) id: string, @Body() body: { text?: unknown }, @Request() req) {
    return this.plans.addLine(id, body?.text, req.user);
  }

  @Patch('tasks/:id/checklist/:itemId')
  @RequirePermission('tasks:update')
  @ApiOperation({ summary: 'Reword or tick a checklist line' })
  updateLine(
    @Param('id', uuid) id: string,
    @Param('itemId', uuid) itemId: string,
    @Body() body: { text?: unknown; done?: unknown },
    @Request() req,
  ) {
    return this.plans.updateLine(id, itemId, body ?? {}, req.user, parseExpected(req.headers?.[EXPECTED_HEADER]));
  }

  @Delete('tasks/:id/checklist/:itemId')
  @RequirePermission('tasks:update')
  @ApiOperation({ summary: 'Remove a checklist line' })
  removeLine(@Param('id', uuid) id: string, @Param('itemId', uuid) itemId: string, @Request() req) {
    return this.plans.removeLine(id, itemId, req.user);
  }
}
