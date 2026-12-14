/**
 * Project templates (PLAN_V2 M2): saves a project's plan under a name and starts new projects from it. The shape of
 * the plan comes from project-templates.ts; this loads the project's phases, steps and checklists in the caller's
 * organisation, and on apply writes the new project, its phases, steps (as ordinary tasks with nobody on them, so the
 * board shows them as needing somebody) and checklists in one transaction - all of it or none.
 *
 *   GET    /project-templates                     the organisation's templates           (projects:read)
 *   POST   /projects/:id/template {name}          save this project's plan as one         (projects:create)
 *   POST   /project-templates/:id/apply {name, startDate}   a new project from it         (projects:create)
 *   DELETE /project-templates/:id                 remove one; projects made from it stay  (projects:create)
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { TaskChecklistItem } from './entities/checklist-item.entity';
import { ProjectPhase } from './entities/project-phase.entity';
import { ProjectTemplate } from './entities/project-template.entity';
import { Project, ProjectStatus } from './entities/project.entity';
import { TaskStatus, WorkTask } from './entities/task.entity';
import { clockFrom } from './organization-clock';
import { MAX_TEMPLATES, anchorOf, cleanTemplateName, layOut, stepCount, templateFrom } from './project-templates';
import { todayIn } from './task-completion';
import { isCalendarDay } from '../shared/dates/calendar-day';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

@Injectable()
export class ProjectTemplatesService {
  constructor(
    @InjectRepository(ProjectTemplate) private readonly templates: Repository<ProjectTemplate>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(ProjectPhase) private readonly phases: Repository<ProjectPhase>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(TaskChecklistItem) private readonly checklist: Repository<TaskChecklistItem>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId };
  }

  private async today(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return todayIn(clockFrom(organization?.settings).timeZone);
  }

  /** The list, newest first, without the plans themselves. */
  async list(user: CurrentUser) {
    const { organizationId } = this.me(user);
    const rows = await this.templates.find({ where: { organizationId }, order: { createdAt: 'DESC' } });
    return rows.map(({ id, name, stepCount: steps, createdBy, createdAt, plan }) => ({
      id,
      name,
      steps,
      phases: plan.phases.map((phase) => phase.name),
      createdBy,
      createdAt,
    }));
  }

  /** Saves the project's plan as it is now. */
  async saveFrom(projectId: string, input: { name?: unknown }, user: CurrentUser) {
    const me = this.me(user);
    const name = cleanTemplateName(input?.name);
    if (!name) throw apiError(ErrorCode.ValidationFailed, 'name');
    const project = await this.projects.findOne({ where: { id: projectId, organizationId: me.organizationId } });
    if (!project) throw apiError(ErrorCode.ResourceNotFound, 'Project');
    if ((await this.templates.count({ where: { organizationId: me.organizationId } })) >= MAX_TEMPLATES) {
      throw apiError(ErrorCode.ValidationFailed, 'templates');
    }

    const [phases, steps] = await Promise.all([
      this.phases.find({ where: { projectId: project.id } }),
      this.tasks.find({ where: { projectId: project.id, organizationId: me.organizationId } }),
    ]);
    const lines = steps.length
      ? await this.checklist.find({ where: { taskId: In(steps.map((step) => step.id)) }, order: { position: 'ASC', createdAt: 'ASC' } })
      : [];
    const checklists = new Map<string, string[]>();
    for (const line of lines) checklists.set(line.taskId, [...(checklists.get(line.taskId) ?? []), line.text]);

    const start = anchorOf(project.startDate, phases, steps, await this.today(me.organizationId));
    const plan = templateFrom(start, phases, steps, checklists);
    const saved = await this.templates.save(
      this.templates.create({ organizationId: me.organizationId, name, plan, stepCount: stepCount(plan), createdBy: me.id }),
    );
    return { id: saved.id, name: saved.name, steps: saved.stepCount, phases: plan.phases.map((phase) => phase.name) };
  }

  /** A new project laid out from the template, starting on `startDate` (today when left out). */
  async apply(id: string, input: { name?: unknown; startDate?: unknown }, user: CurrentUser) {
    const me = this.me(user);
    const template = await this.templates.findOne({ where: { id, organizationId: me.organizationId } });
    if (!template) throw apiError(ErrorCode.ResourceNotFound, 'Template');
    const name = cleanTemplateName(input?.name);
    if (!name) throw apiError(ErrorCode.ValidationFailed, 'name');
    let start = await this.today(me.organizationId);
    if (input?.startDate !== undefined && input.startDate !== null && input.startDate !== '') {
      if (!isCalendarDay(input.startDate)) throw apiError(ErrorCode.ValidationFailed, 'startDate');
      start = input.startDate;
    }
    const laid = layOut(template.plan, start);
    const lastDay = [...laid.phases.map((phase) => phase.dueDate), ...laid.steps.map((step) => step.dueDate)].filter(Boolean).sort().pop() ?? null;

    return this.projects.manager.transaction(async (manager) => {
      const project = await manager.save(
        manager.create(Project, {
          name,
          organizationId: me.organizationId,
          ownerId: me.id,
          status: ProjectStatus.PLANNED,
          startDate: start,
          dueDate: lastDay ?? undefined,
        }),
      );
      const phases = await manager.save(
        laid.phases.map((phase) =>
          manager.create(ProjectPhase, { organizationId: me.organizationId, projectId: project.id, name: phase.name, position: phase.position, dueDate: phase.dueDate, createdBy: me.id }),
        ),
      );
      const tasks = await manager.save(
        laid.steps.map((step) =>
          manager.create(WorkTask, {
            organizationId: me.organizationId,
            projectId: project.id,
            title: step.title,
            description: step.description || undefined,
            estimatedHours: step.estimatedHours,
            priority: step.priority,
            dueDate: step.dueDate ?? undefined,
            status: TaskStatus.TODO,
            reporterId: me.id,
            phaseId: step.phaseIndex === null ? null : phases[step.phaseIndex].id,
            position: step.position,
          }),
        ),
      );
      // Prerequisites point at the new steps, by their place in the plan.
      const waiting = laid.steps
        .map((step, index) => ({ task: tasks[index], on: step.dependsOn }))
        .filter((pair) => pair.on !== null);
      for (const pair of waiting) pair.task.dependsOnTaskId = tasks[pair.on as number].id;
      if (waiting.length) await manager.save(waiting.map((pair) => pair.task));
      const lines = laid.steps.flatMap((step, index) =>
        step.checklist.map((text, position) =>
          manager.create(TaskChecklistItem, { organizationId: me.organizationId, taskId: tasks[index].id, text, position, createdBy: me.id }),
        ),
      );
      if (lines.length) await manager.save(lines);
      return { projectId: project.id, name: project.name, phases: phases.length, steps: tasks.length, startDate: start, dueDate: lastDay };
    });
  }

  async remove(id: string, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const template = await this.templates.findOne({ where: { id, organizationId } });
    if (!template) throw apiError(ErrorCode.ResourceNotFound, 'Template');
    await this.templates.softRemove(template);
    return { removed: true };
  }
}
