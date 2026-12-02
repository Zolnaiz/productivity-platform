/**
 * Directives (PLAN_V2 M14): the boss (directives:create) gives a manager a goal; the manager (directives:read)
 * accepts it, links the projects it was broken into, and either side marks it done. Its progress is the linked
 * projects' finished steps (directives.ts), worked out on every read. Each step tells the other side.
 *
 * Who sees what: the boss sees every directive of the organisation; a manager sees the ones given to them.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import {
  acceptRefusal,
  cleanDirective,
  directiveProgress,
  DirectiveRefusal,
  finishRefusal,
  isLate,
  linkRefusal,
} from './directives';
import { Directive } from './entities/people.entity';
import { Project } from './entities/project.entity';
import { WorkTask } from './entities/task.entity';
import { NotificationsService } from './notifications.service';
import { PeopleService } from './people.service';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

const refuse = (refusal: DirectiveRefusal): never => {
  throw refusal === 'not_yours' ? apiError(ErrorCode.AccessDenied) : apiError(ErrorCode.DirectiveState);
};

@Injectable()
export class DirectivesService {
  constructor(
    @InjectRepository(Directive) private readonly directives: Repository<Directive>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly notifications: NotificationsService,
    private readonly people: PeopleService,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId, isBoss: hasPermission(user.role, 'directives:create') };
  }

  private async one(id: string, user: CurrentUser) {
    const me = this.me(user);
    const directive = await this.directives.findOne({ where: { id, organizationId: me.organizationId } });
    // A manager is told a directive given to someone else does not exist.
    if (!directive || (!me.isBoss && directive.assigneeId !== me.id && directive.createdBy !== me.id)) {
      throw apiError(ErrorCode.ResourceNotFound, 'Directive');
    }
    return { me, directive };
  }

  /** Directives the viewer may see, with progress, lateness and the linked projects' names. */
  async list(user: CurrentUser) {
    const me = this.me(user);
    const rows = await this.directives.find({
      where: me.isBoss ? { organizationId: me.organizationId } : { organizationId: me.organizationId, assigneeId: me.id },
      order: { createdAt: 'DESC' },
    });
    const projectIds = [...new Set(rows.flatMap((row) => row.projectIds ?? []))];
    const [projects, tasks, { today }] = await Promise.all([
      projectIds.length ? this.projects.find({ where: { id: In(projectIds) }, select: ['id', 'name', 'status'] }) : [],
      projectIds.length ? this.tasks.find({ where: { projectId: In(projectIds) }, select: ['projectId', 'status'] }) : [],
      this.people.organization(me.organizationId),
    ]);
    return rows.map((row) => ({
      ...row,
      progress: directiveProgress(row.projectIds, tasks),
      late: isLate(row, today),
      projects: (row.projectIds ?? []).map((id) => projects.find((project) => project.id === id) ?? { id, name: '', status: 'gone' }),
    }));
  }

  async create(input: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    const draft = cleanDirective(input);
    if ('invalid' in draft) throw apiError(ErrorCode.ValidationFailed, draft.invalid);
    // Only to an active manager of this organisation: somebody who can accept it and give out the work.
    const assignee = await this.users.findOne({
      where: { id: draft.assigneeId, organizationId: me.organizationId, isActive: true },
      select: ['id', 'role'],
    });
    if (!assignee || !hasPermission(assignee.role, 'directives:read')) throw apiError(ErrorCode.ValidationFailed, 'assigneeId');
    const saved = await this.directives.save(
      this.directives.create({ ...draft, organizationId: me.organizationId, createdBy: me.id, status: 'sent', projectIds: [] }),
    );
    await this.tell(saved.assigneeId, saved, 'raised.directiveSent', `New directive: ${saved.title}`, me.id);
    return (await this.list(user)).find((row) => row.id === saved.id);
  }

  async accept(id: string, user: CurrentUser) {
    const { me, directive } = await this.one(id, user);
    const refusal = acceptRefusal(directive, me.id);
    if (refusal) refuse(refusal);
    directive.status = 'accepted';
    directive.acceptedAt = new Date();
    await this.directives.save(directive);
    await this.tell(directive.createdBy, directive, 'raised.directiveAccepted', `Directive accepted: ${directive.title}`, me.id);
    return (await this.list(user)).find((row) => row.id === id);
  }

  /** Links (or with `linked: false` unlinks) one project of the organisation. */
  async link(id: string, projectId: string, linked: boolean, user: CurrentUser) {
    const { me, directive } = await this.one(id, user);
    const refusal = linkRefusal(directive, me.id);
    if (refusal) refuse(refusal);
    const project = await this.projects.findOne({ where: { id: projectId, organizationId: me.organizationId } });
    if (!project) throw apiError(ErrorCode.ResourceNotFound, 'Project');
    const ids = new Set(directive.projectIds ?? []);
    if (linked) ids.add(project.id);
    else ids.delete(project.id);
    directive.projectIds = [...ids];
    await this.directives.save(directive);
    return (await this.list(user)).find((row) => row.id === id);
  }

  async finish(id: string, user: CurrentUser) {
    const { me, directive } = await this.one(id, user);
    const refusal = finishRefusal(directive, me.id);
    if (refusal) refuse(refusal);
    directive.status = 'done';
    directive.doneAt = new Date();
    await this.directives.save(directive);
    const other = me.id === directive.createdBy ? directive.assigneeId : directive.createdBy;
    await this.tell(other, directive, 'raised.directiveDone', `Directive done: ${directive.title}`, me.id);
    return (await this.list(user)).find((row) => row.id === id);
  }

  /** One notification per step; never to the person who took it, and a failed delivery undoes nothing. */
  private async tell(userId: string, directive: Directive, titleKey: string, title: string, actorId: string) {
    if (!userId || userId === actorId) return;
    try {
      await this.notifications.notify({
        userId,
        organizationId: directive.organizationId,
        title,
        titleKey,
        titleParams: { title: directive.title },
        body: directive.dueDate ? `Due ${directive.dueDate}` : '',
        bodyKey: directive.dueDate ? 'raised.dueOn' : undefined,
        bodyParams: directive.dueDate ? { date: String(directive.dueDate).slice(0, 10) } : undefined,
        link: '/home',
        sourceType: 'directive',
        sourceId: `${directive.id}:${titleKey}`,
      });
    } catch {
      // The directive stands either way.
    }
  }
}
