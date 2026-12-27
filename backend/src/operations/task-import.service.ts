/**
 * Brings an organization's existing work in from a file, for the day it starts using the platform: the web reads the
 * CSV or Excel file (admin-web utils/taskSheet.ts) and sends its lines here; the rules are in task-import.ts.
 *
 * Unlike raising tasks one by one (task-records.ts), it tells nobody: a hundred notices about work people already
 * have would teach them to ignore the next one. And it is for administrators, who may give work across departments
 * and past the workload limit anyway.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { User } from '../users/entities/user.entity';
import { TaskImportRowDto } from './dto/task-import.dto';
import { Project, ProjectStatus } from './entities/project.entity';
import { TaskStatus, WorkTask } from './entities/task.entity';
import { checkTaskRows } from './task-import';

type CurrentUser = { id?: string; organizationId?: string };

@Injectable()
export class TaskImportService {
  constructor(
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  /** What each line comes to and, unless it is a dry run, the good lines saved: all of them or, if one fails, none. */
  async importTasks(rows: TaskImportRowDto[], user: CurrentUser, dryRun = false) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const { id: importedBy, organizationId } = user;
    const [people, projects, tasks] = await Promise.all([
      this.users.find({ where: { organizationId, isActive: true }, select: ['id', 'email', 'firstName', 'lastName'] }),
      this.projects.find({ where: { organizationId }, select: ['id', 'name'] }),
      this.tasks.find({ where: { organizationId }, select: ['id', 'title', 'projectId', 'assigneeId', 'dueDate'] }),
    ]);
    const checked = checkTaskRows({ rows, people, projects, tasks });
    const good = checked.filter((row) => !row.error);
    // By folded name, so "Line 3" and "line 3" in one file are one project, spelled as it came first.
    const newProjects = new Map<string, string>();
    for (const { newProject } of good) {
      if (newProject && !newProjects.has(newProject.toLowerCase())) newProjects.set(newProject.toLowerCase(), newProject);
    }

    if (!dryRun && good.length) {
      await this.tasks.manager.transaction(async (manager) => {
        const made = await manager.save(
          [...newProjects.values()].map((name) => manager.create(Project, { name, organizationId, ownerId: importedBy, status: ProjectStatus.ACTIVE })),
        );
        const madeIds = new Map(made.map((project) => [project.name.toLowerCase(), project.id]));
        await manager.save(
          good.map(({ title, description, projectId, newProject, assigneeId, dueDate, priority }) =>
            manager.create(WorkTask, {
              title,
              description,
              projectId: projectId ?? madeIds.get((newProject ?? '').toLowerCase()),
              assigneeId,
              dueDate,
              priority,
              organizationId,
              reporterId: importedBy,
              status: TaskStatus.TODO,
            }),
          ),
          { chunk: 200 },
        );
      });
    }

    return {
      dryRun,
      total: rows.length,
      valid: good.length,
      newProjects: [...newProjects.values()],
      rows: checked.map(({ row, title, error }) => ({ row, title, status: error ? 'error' : 'ok', ...(error ? { error } : {}) })),
    };
  }
}
