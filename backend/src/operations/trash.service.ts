/**
 * The trash (PLAN_V2 M2; rules in trash.ts): lists the projects and tasks deleted in the caller's organisation in the
 * last 30 days and brings one back. A restored row is the same row, so its phases, checklist, files and history
 * come back with it. A task whose project is still in the trash is refused until the project is restored, so no
 * task comes back pointing at a project nobody can see.
 *
 *   GET  /trash                         what can still be restored          (tasks:delete)
 *   POST /trash/projects/:id/restore    bring a project back                (projects:delete)
 *   POST /trash/tasks/:id/restore       bring a task back                   (tasks:delete)
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThan, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { Project } from './entities/project.entity';
import { WorkTask } from './entities/task.entity';
import { inTrash, MAX_TRASH, trashCutoff, trashList } from './trash';

type CurrentUser = { id?: string; organizationId?: string };

@Injectable()
export class TrashService {
  constructor(
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
  ) {}

  private organizationOf(user: CurrentUser) {
    if (!user?.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return user.organizationId;
  }

  async list(user: CurrentUser, now = new Date()) {
    const organizationId = this.organizationOf(user);
    const recent = { organizationId, deletedAt: MoreThan(trashCutoff(now)) };
    const [projects, tasks] = await Promise.all([
      this.projects.find({ where: recent, withDeleted: true, order: { deletedAt: 'DESC' }, take: MAX_TRASH }),
      this.tasks.find({ where: recent, withDeleted: true, order: { deletedAt: 'DESC' }, take: MAX_TRASH }),
    ]);
    // A task's project may be live or deleted; either way its name helps tell the steps apart.
    const projectIds = [...new Set(tasks.map((task) => task.projectId).filter((id): id is string => Boolean(id)))];
    const owners = projectIds.length
      ? await this.projects.find({ where: { id: In(projectIds), organizationId }, withDeleted: true, select: { id: true, name: true } })
      : [];
    return trashList(projects, tasks, new Map(owners.map((project) => [project.id, project.name])), now);
  }

  async restoreProject(id: string, user: CurrentUser, now = new Date()) {
    const organizationId = this.organizationOf(user);
    const project = await this.projects.findOne({ where: { id, organizationId }, withDeleted: true });
    if (!project || !inTrash(project.deletedAt, now)) throw apiError(ErrorCode.ResourceNotFound, 'Project');
    await this.projects.restore({ id, organizationId });
    return { kind: 'project', id, name: project.name, restored: true };
  }

  async restoreTask(id: string, user: CurrentUser, now = new Date()) {
    const organizationId = this.organizationOf(user);
    const task = await this.tasks.findOne({ where: { id, organizationId }, withDeleted: true });
    if (!task || !inTrash(task.deletedAt, now)) throw apiError(ErrorCode.ResourceNotFound, 'Task');
    if (task.projectId) {
      const project = await this.projects.findOne({ where: { id: task.projectId, organizationId }, withDeleted: true });
      if (project?.deletedAt) throw apiError(ErrorCode.ValidationFailed, 'project');
    }
    await this.tasks.restore({ id, organizationId });
    return { kind: 'task', id, name: task.title, restored: true };
  }
}
