/**
 * A project's plan (PLAN_V2 M2): loads the project's phases, steps (its tasks) and checklists within the caller's
 * organisation, asks project-plan.ts whether a change is allowed, and saves it with who made it. Progress is never
 * stored: it is worked out from the steps every time the plan is read, so it cannot drift from them.
 *
 * Creating, editing and finishing the steps themselves stays in OperationsService (/tasks): a step is an ordinary
 * task with a phase, a position and maybe a prerequisite, so the board, the workload and the reports see it too.
 */
import { assertNotStale } from '../shared/concurrency/expected';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { TaskChecklistItem } from './entities/checklist-item.entity';
import { ProjectPhase } from './entities/project-phase.entity';
import { Project } from './entities/project.entity';
import { WorkTask } from './entities/task.entity';
import { clockFrom } from './organization-clock';
import {
  checklistProgress,
  checklistRefusal,
  cleanLine,
  dependencyRefusal,
  MAX_PHASE_NAME,
  nextPosition,
  orderRefusal,
  planProgress,
  PlanOrder,
  positionsOf,
  waitingOn,
} from './project-plan';
import { todayIn } from './task-completion';
import { isCalendarDay } from '../shared/dates/calendar-day';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

export interface PhaseInput {
  name?: unknown;
  dueDate?: unknown;
}

export interface StepPlacement {
  phaseId?: string | null;
  dependsOnTaskId?: string | null;
}

/** A date the client sent, as YYYY-MM-DD, or null to clear it. Anything else is refused rather than guessed. */
const dateOrNull = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'string' && isCalendarDay(value.slice(0, 10))) return value.slice(0, 10);
  throw apiError(ErrorCode.ValidationFailed, 'dueDate');
};

@Injectable()
export class ProjectPlanService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(ProjectPhase) private readonly phases: Repository<ProjectPhase>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(TaskChecklistItem) private readonly checklist: Repository<TaskChecklistItem>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId, canManageTasks: hasPermission(user.role, 'tasks:create') };
  }

  private async project(projectId: string, user: CurrentUser) {
    const project = await this.projects.findOne({ where: { id: projectId, organizationId: this.me(user).organizationId } });
    if (!project) throw apiError(ErrorCode.ResourceNotFound, 'Project');
    return project;
  }

  private async phase(project: Project, phaseId: string) {
    const phase = await this.phases.findOne({ where: { id: phaseId, projectId: project.id } });
    if (!phase) throw apiError(ErrorCode.ResourceNotFound, 'Phase');
    return phase;
  }

  private projectSteps(project: Project) {
    return this.tasks.find({ where: { projectId: project.id, organizationId: project.organizationId } });
  }

  private async today(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return todayIn(clockFrom(organization?.settings).timeZone);
  }

  /**
   * The plan as the web draws it: phases in order, steps in order with whether each waits and how much of its
   * checklist is ticked, and the progress. A person who is not a manager sees only their own steps, as on /tasks,
   * but the counts are the whole project's.
   */
  async plan(projectId: string, user: CurrentUser) {
    const me = this.me(user);
    const project = await this.project(projectId, user);
    const [phases, steps, today] = await Promise.all([
      this.phases.find({ where: { projectId: project.id }, order: { position: 'ASC', createdAt: 'ASC' } }),
      this.projectSteps(project),
      this.today(project.organizationId!),
    ]);
    const lines = steps.length
      ? await this.checklist.find({ where: { taskId: In(steps.map((step) => step.id)) }, select: ['taskId', 'doneAt'] })
      : [];
    const byId = new Map(steps.map((step) => [step.id, step]));
    const visible = user.role === 'user' ? steps.filter((step) => step.assigneeId === me.id) : steps;

    return {
      project: { id: project.id, name: project.name, requiresApproval: !!project.requiresApproval, dueDate: project.dueDate ?? null },
      today,
      phases,
      steps: visible
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || +new Date(a.createdAt) - +new Date(b.createdAt))
        .map((step) => ({
          ...step,
          waitingOn: waitingOn(step, byId)?.id ?? null,
          checklist: checklistProgress(lines.filter((line) => line.taskId === step.id)),
        })),
      progress: planProgress(phases, steps, today),
    };
  }

  async addPhase(projectId: string, input: PhaseInput, user: CurrentUser) {
    const me = this.me(user);
    const project = await this.project(projectId, user);
    const name = cleanLine(input?.name, MAX_PHASE_NAME);
    if (!name) throw apiError(ErrorCode.ValidationFailed, 'name');
    const existing = await this.phases.find({ where: { projectId: project.id }, select: ['position'] });
    await this.phases.save(
      this.phases.create({
        organizationId: me.organizationId,
        projectId: project.id,
        name,
        dueDate: dateOrNull(input?.dueDate),
        position: nextPosition(existing),
        createdBy: me.id,
      }),
    );
    return this.plan(project.id, user);
  }

  async updatePhase(projectId: string, phaseId: string, input: PhaseInput, user: CurrentUser) {
    const me = this.me(user);
    const project = await this.project(projectId, user);
    const phase = await this.phase(project, phaseId);
    if (input?.name !== undefined) {
      const name = cleanLine(input.name, MAX_PHASE_NAME);
      if (!name) throw apiError(ErrorCode.ValidationFailed, 'name');
      phase.name = name;
    }
    if (input?.dueDate !== undefined) phase.dueDate = dateOrNull(input.dueDate);
    phase.updatedBy = me.id;
    await this.phases.save(phase);
    return this.plan(project.id, user);
  }

  /** Removes the phase; its steps stay in the project, unplaced, so no work is lost with it. */
  async removePhase(projectId: string, phaseId: string, user: CurrentUser) {
    const me = this.me(user);
    const project = await this.project(projectId, user);
    const phase = await this.phase(project, phaseId);
    await this.tasks.update({ phaseId: phase.id, projectId: project.id }, { phaseId: null, updatedBy: me.id });
    await this.phases.softRemove(phase);
    return this.plan(project.id, user);
  }

  /** The whole order after a drag: phases, and the steps of each phase (see project-plan.ts orderRefusal). */
  async reorder(projectId: string, order: PlanOrder, user: CurrentUser) {
    const me = this.me(user);
    const project = await this.project(projectId, user);
    const [phases, steps] = await Promise.all([
      this.phases.find({ where: { projectId: project.id } }),
      this.projectSteps(project),
    ]);
    if (orderRefusal(phases, steps, order)) throw apiError(ErrorCode.PlanChanged);

    const positions = positionsOf(order);
    await this.phases.manager.transaction(async (manager) => {
      for (const phase of phases) {
        const position = positions.phases.get(phase.id)!;
        if (phase.position !== position) await manager.update(ProjectPhase, { id: phase.id }, { position });
      }
      for (const step of steps) {
        const next = positions.steps.get(step.id)!;
        if ((step.phaseId ?? null) !== next.phaseId || step.position !== next.position) {
          await manager.update(WorkTask, { id: step.id }, { ...next, updatedBy: me.id });
        }
      }
    });
    return this.plan(project.id, user);
  }

  /** Puts a step into a phase and/or makes it wait for another step of the same project. */
  async placeStep(projectId: string, taskId: string, placement: StepPlacement, user: CurrentUser) {
    const me = this.me(user);
    const project = await this.project(projectId, user);
    const steps = await this.projectSteps(project);
    const step = steps.find((candidate) => candidate.id === taskId);
    if (!step) throw apiError(ErrorCode.ResourceNotFound, 'Task');

    if (placement?.phaseId !== undefined && placement.phaseId !== (step.phaseId ?? null)) {
      if (placement.phaseId) await this.phase(project, placement.phaseId);
      const phaseSteps = steps.filter((candidate) => (candidate.phaseId ?? null) === (placement.phaseId ?? null));
      step.phaseId = placement.phaseId ?? null;
      step.position = nextPosition(phaseSteps);
    }
    if (placement?.dependsOnTaskId !== undefined) {
      if (dependencyRefusal(step.id, placement.dependsOnTaskId, steps)) throw apiError(ErrorCode.StepDependency);
      step.dependsOnTaskId = placement.dependsOnTaskId || null;
    }
    step.updatedBy = me.id;
    await this.tasks.save(step);
    return this.plan(project.id, user);
  }

  // ── Checklist of one step ─────────────────────────────────────────────────

  private async stepFor(taskId: string, user: CurrentUser, change: boolean) {
    const me = this.me(user);
    const task = await this.tasks.findOne({ where: { id: taskId, organizationId: me.organizationId } });
    // Somebody who may not see the task is told it is not there, as on /tasks.
    if (!task || (user.role === 'user' && task.assigneeId !== me.id)) throw apiError(ErrorCode.ResourceNotFound, 'Task');
    if (change && checklistRefusal(task, me)) throw apiError(ErrorCode.AccessDenied);
    return { me, task };
  }

  private lines(taskId: string) {
    return this.checklist.find({ where: { taskId }, order: { position: 'ASC', createdAt: 'ASC' } });
  }

  async checklistOf(taskId: string, user: CurrentUser) {
    const { task } = await this.stepFor(taskId, user, false);
    return this.lines(task.id);
  }

  async addLine(taskId: string, text: unknown, user: CurrentUser) {
    const { me, task } = await this.stepFor(taskId, user, true);
    const clean = cleanLine(text);
    if (!clean) throw apiError(ErrorCode.ValidationFailed, 'text');
    const existing = await this.lines(task.id);
    await this.checklist.save(
      this.checklist.create({
        organizationId: me.organizationId,
        taskId: task.id,
        text: clean,
        position: nextPosition(existing),
        createdBy: me.id,
      }),
    );
    return this.lines(task.id);
  }

  /** Rewords a line and/or ticks it; ticking records who and when, unticking clears both. */
  async updateLine(
    taskId: string,
    lineId: string,
    change: { text?: unknown; done?: unknown },
    user: CurrentUser,
    expected: Record<string, unknown> | null = null,
  ) {
    const { me, task } = await this.stepFor(taskId, user, true);
    const line = await this.checklist.findOne({ where: { id: lineId, taskId: task.id } });
    if (!line) throw apiError(ErrorCode.ResourceNotFound, 'Checklist item');
    // A tick kept offline: refused if somebody else changed the line (shared/concurrency/expected.ts).
    assertNotStale(expected, { done: !!line.doneAt, text: line.text }, change);
    if (change?.text !== undefined) {
      const clean = cleanLine(change.text);
      if (!clean) throw apiError(ErrorCode.ValidationFailed, 'text');
      line.text = clean;
    }
    if (typeof change?.done === 'boolean' && change.done !== !!line.doneAt) {
      line.doneAt = change.done ? new Date() : null;
      line.doneBy = change.done ? me.id : null;
    }
    line.updatedBy = me.id;
    await this.checklist.save(line);
    return this.lines(task.id);
  }

  async removeLine(taskId: string, lineId: string, user: CurrentUser) {
    const { task } = await this.stepFor(taskId, user, true);
    const line = await this.checklist.findOne({ where: { id: lineId, taskId: task.id } });
    if (!line) throw apiError(ErrorCode.ResourceNotFound, 'Checklist item');
    await this.checklist.softRemove(line);
    return this.lines(task.id);
  }
}
