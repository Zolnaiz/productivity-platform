/**
 * Work tasks (STATUS P2-15, split out of operations.service.ts): finding, raising, editing and removing a task, and
 * what each change sets off - telling the person it is given to, asking another department's manager (M1), keeping
 * within the workload rule (M12), closing the red tag or moving the improvement it came from, and telling the next
 * steps of a plan they can start. OperationsService keeps the routes' API and calls this; AuditRecords raises its
 * corrective work through createTask so it is deduped and announced the same way.
 */
import { IsNull, Repository, Not } from 'typeorm';
import { changeOne } from '../shared/concurrency/change-one';
import { assertNotStale } from '../shared/concurrency/expected';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { User } from '../users/entities/user.entity';
import { ApprovalsService } from './approvals.service';
import { FiveSGuideline } from './entities/five-s-guideline.entity';
import { FiveSLayout } from './entities/five-s-layout.entity';
import { Project } from './entities/project.entity';
import { TaskSource, TaskStatus, WorkTask } from './entities/task.entity';
import { FiveSRecords } from './five-s-records';
import { NotificationsService } from './notifications.service';
import { reviewerToTell } from './deliverables';
import { assertMember, assertOwnProject, isMember, OrganizationScope } from './organization-scope';
import { completionRefusal, startsNow } from './project-plan';
import { stampCompletion, withoutCompletionDate } from './task-completion';
import { WorkloadService } from './workload.service';

type CurrentUser = { id?: string; role?: string; organizationId?: string };

/**
 * Forgets the server's wording of a title or description somebody rewrote.
 *
 * A raised task carries a key its clients word in the reader's language. Left
 * in place after an edit, the key would keep showing the old sentence and hide
 * the new one - the edit would look as if it had not saved.
 */
const withoutStaleWording = (task: WorkTask, payload: Partial<WorkTask>): Partial<WorkTask> => ({
  ...payload,
  ...('title' in payload && payload.title !== task.title ? { titleKey: null as never, titleParams: {} } : {}),
  ...('description' in payload && payload.description !== task.description
    ? { descriptionKey: null as never, descriptionParams: {} }
    : {}),
});

/** Postgres unique-violation. Other drivers surface it differently. */
const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';

/** What TaskRecords works with, handed over by OperationsService; the optional ones are absent in hand-built specs. */
export interface TaskRecordsDeps {
  tasks: Repository<WorkTask>;
  projects: Repository<Project>;
  fiveSLayouts: Repository<FiveSLayout>;
  guidelines: Repository<FiveSGuideline>;
  notifications: NotificationsService;
  scope: OrganizationScope;
  fiveS: FiveSRecords;
  users?: Repository<User>;
  workload?: WorkloadService;
  approvals?: ApprovalsService;
}

export class TaskRecords {
  constructor(private readonly deps: TaskRecordsDeps) {}

  async removeTask(id: string, user: CurrentUser) {
    const { tasks, scope } = this.deps;
    const task = await scope.findOneScoped(tasks, id, user, 'Task');
    await tasks.softRemove(task);
    return { id, deleted: true };
  }

  /** The organisation's tasks, newest first; an employee sees only their own. */
  findTasks(user: CurrentUser, projectId?: string) {
    const { tasks, scope } = this.deps;
    return tasks.find({
      where: {
        ...scope.organizationWhere(user),
        ...(user?.role === 'user' ? { assigneeId: user.id } : {}),
        ...(projectId ? { projectId } : {}),
      },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * Puts a line on the person's own list (TaskSource.SELF).
   *
   * No due date: K1 and K2 measure work somebody was given, and a promise made
   * only to oneself would let anybody raise their own on-time rate.
   */
  createOwnTask(title: string, user: CurrentUser) {
    if (!user?.id) throw apiError(ErrorCode.AccessDenied);
    return this.createTask({ title: title.trim(), assigneeId: user.id, reporterId: user.id, sourceType: TaskSource.SELF }, user);
  }

  /** Takes a line off the person's own list; anything they did not add themselves reads as not found. */
  async removeOwnTask(id: string, user: CurrentUser) {
    const { tasks, scope } = this.deps;
    const task = await scope.findOneScoped(tasks, id, user, 'Task');
    if (task.sourceType !== TaskSource.SELF || !user?.id || task.assigneeId !== user.id) {
      throw apiError(ErrorCode.ResourceNotFound, 'Task');
    }
    await tasks.softRemove(task);
    return { id, deleted: true };
  }

  async createTask(payload: Partial<WorkTask>, user: CurrentUser) {
    const { tasks, projects, users, scope, approvals, workload } = this.deps;
    const organizationId = scope.resolveOrganizationId(user, payload.organizationId);
    const existing = await this.findOpenTaskForSource(payload, organizationId);

    // A finding raises one task, not one per press of the button. Deduping
    // here rather than in the browser means the mobile app gets it too.
    if (existing) {
      return existing;
    }

    /*
      A person asking is told no. The scheduler, which calls with no person,
      may name a zone owner whose account is gone or has moved on; refusing
      would drop the audit entirely, so the work is raised with nobody on it
      and shows up on the board as needing somebody.
    */
    // Work for somebody of another department is asked for, not given (M1): the task is made with nobody on
    // it and that department's manager is asked to let them take it.
    let askFor: string | null = null;
    await assertOwnProject(projects, payload.projectId, organizationId);
    if (user?.id) {
      await assertMember(users, payload.assigneeId, organizationId, 'assigneeId');
      await assertMember(users, payload.reporterId, organizationId, 'reporterId');
      if (await approvals?.needsRequest(payload.assigneeId, user)) {
        askFor = payload.assigneeId!;
        payload = { ...payload, assigneeId: undefined };
      } else {
        await workload?.assertWithinLimit(payload.assigneeId, payload, user);
      }
    } else if (!(await isMember(users, payload.assigneeId, organizationId))) {
      payload = { ...payload, assigneeId: undefined };
    }

    const task = tasks.create({
      ...withoutCompletionDate(payload),
      organizationId,
      reporterId: payload.reporterId || user?.id,
    });
    stampCompletion(task, undefined);

    try {
      const saved = await tasks.save(task);

      await this.tellTheAssignee(saved, user);

      if (askFor) {
        const request = await approvals!.askToAssign(saved, askFor, user);
        return { ...saved, assignmentRequest: { id: request.id, approverId: request.approverId } };
      }
      return saved;
    } catch (error) {
      // The lookup above is a read before a write, so two callers can both
      // pass it — two scheduler replicas at six, or a double-clicked button.
      // A partial unique index makes the database the arbiter; losing that
      // race means somebody else raised the work, which is the right outcome.
      const raced = isUniqueViolation(error) ? await this.findOpenTaskForSource(payload, organizationId) : null;

      if (raced) {
        return raced;
      }

      throw error;
    }
  }

  /**
   * Tells whoever the work was given to that it exists.
   *
   * Only for a task that was just created: the dedupe above returns the
   * existing one without coming here, so an audit the scheduler re-raises
   * every morning until it is done reaches its owner once rather than daily.
   *
   * Nobody is told about work they gave themselves — saying "you have a new
   * task" to the person who has just typed it is how an inbox becomes
   * something people stop reading. And a failure to deliver is swallowed on
   * purpose: the task is the work, and it must survive the telling failing.
   */
  private async tellTheAssignee(task: WorkTask, user: CurrentUser) {
    if (!task.assigneeId || task.assigneeId === user?.id) return;

    try {
      await this.deps.notifications.notify({
        userId: task.assigneeId,
        organizationId: task.organizationId,
        title: task.title,
        // Carried through rather than re-derived: the inbox says exactly what
        // the task says, in whatever language the reader has chosen.
        titleKey: task.titleKey,
        titleParams: task.titleParams,
        body: task.dueDate ? `Due ${task.dueDate}` : '',
        bodyKey: task.dueDate ? 'raised.dueOn' : undefined,
        bodyParams: task.dueDate ? { date: String(task.dueDate).slice(0, 10) } : undefined,
        link: `/tasks/${task.id}`,
        sourceType: 'work_task',
        sourceId: task.id,
      });
    } catch {
      // Deliberately silent: see above.
    }
  }

  /**
   * The open task already raised for a finding, if there is one.
   *
   * Only unfinished tasks count: a red tag that comes back after its task was
   * completed is a new occurrence and deserves new work, which is also the
   * signal that a standard is not holding.
   */
  private findOpenTaskForSource(payload: Partial<WorkTask>, organizationId?: string) {
    if (!payload.sourceType || !payload.sourceId) {
      return Promise.resolve(null);
    }

    return this.deps.tasks.findOne({
      where: {
        organizationId,
        sourceType: payload.sourceType,
        sourceId: payload.sourceId,
        status: Not(TaskStatus.DONE),
      },
    });
  }

  async updateTask(id: string, payload: Partial<WorkTask>, user: CurrentUser, expected: Record<string, unknown> | null = null) {
    const { tasks, projects, users, scope, approvals, workload } = this.deps;
    const task = await scope.findOneScoped(tasks, id, user, 'Task');
    // Made from an out-of-date view (a change kept offline): refused if what it was made from has moved on.
    assertNotStale(expected, { status: task.status, assigneeId: task.assigneeId ?? null, dueDate: task.dueDate ?? null }, payload);
    if (user?.role === 'user') {
      if (task.assigneeId !== user.id) {
        throw apiError(ErrorCode.ResourceNotFound, 'Task');
      }
      // Moving it along, and saying why the area fell short when it is a fix.
      if (Object.keys(payload).some((field) => field !== 'status' && field !== 'rootCause')) {
        throw apiError(ErrorCode.AccessDenied);
      }
    }
    const statusBefore = task.status;
    const assigneeBefore = task.assigneeId;
    let askFor: string | null = null;
    // A project may say only approved documents finish a step (project-plan.ts); the approval itself comes
    // through here too, after recording the approval, so it passes.
    if ('projectId' in payload) await assertOwnProject(projects, payload.projectId, task.organizationId);
    if (payload.reporterId && payload.reporterId !== task.reporterId) {
      await assertMember(users, payload.reporterId, task.organizationId, 'reporterId');
    }
    if (payload.status && task.projectId) {
      const project = await projects.findOne({
        where: { id: task.projectId, organizationId: task.organizationId ?? IsNull() },
        select: ['id', 'requiresApproval'],
      });
      if (completionRefusal(project, task, payload.status, statusBefore)) throw apiError(ErrorCode.ApprovalRequired);
    }
    if ('assigneeId' in payload) {
      // Documents waiting for review belong to whoever holds the task, and the
      // review refuses its own assignee (deliverables.ts approveRefusal). Were
      // the task handed on meanwhile, its author could approve their own work;
      // it changes hands once the review is decided.
      if (task.reviewStatus === 'submitted' && (payload.assigneeId ?? null) !== (task.assigneeId ?? null)) {
        throw apiError(ErrorCode.DeliverableLocked);
      }
      await assertMember(users, payload.assigneeId, task.organizationId, 'assigneeId');
      // Only when it changes hands: editing a task somebody already holds is not giving them more.
      if (payload.assigneeId && payload.assigneeId !== task.assigneeId) {
        if (!(user as { approvedRequest?: boolean })?.approvedRequest && (await approvals?.needsRequest(payload.assigneeId, user))) {
          // Asked for instead (M1): the rest of the edit is saved, the hand-over waits for the other manager.
          askFor = payload.assigneeId;
          const { assigneeId: _asked, ...rest } = payload;
          payload = rest;
        } else {
          await workload?.assertWithinLimit(payload.assigneeId, { ...task, ...payload, id: task.id }, user);
        }
      }
    }
    // Sign-off, review and the place in the plan each have their own route; a task edit cannot write them.
    const {
      fixSignedOffBy: _by,
      fixSignedOffAt: _at,
      phaseId: _phase,
      position: _position,
      dependsOnTaskId: _dependsOn,
      updatedBy: _updatedBy,
      ...editable
    } = payload;
    scope.assignWithoutOrganizationChange(task, withoutStaleWording(task, withoutCompletionDate(editable)));
    task.updatedBy = user?.id ?? task.updatedBy ?? null;
    stampCompletion(task, statusBefore);
    // A fix reopened is not the fix that was signed off.
    if (task.status !== TaskStatus.DONE) {
      task.fixSignedOffBy = null;
      task.fixSignedOffAt = null;
    }

    const saved = await tasks.save(task);
    await this.closeFindingForCompletedTask(saved, user);
    await this.reviewImprovementForCompletedTask(saved);

    // Work handed to somebody new reaches them the way new work does. Told
    // only when it changed hands, so editing a task does not re-announce it.
    if (saved.assigneeId && saved.assigneeId !== assigneeBefore) {
      await this.tellTheAssignee(saved, user);
    }
    if (saved.status === TaskStatus.REVIEW && statusBefore !== TaskStatus.REVIEW) {
      await this.tellWhoAskedForIt(saved, user);
    }
    if (saved.status === TaskStatus.DONE && statusBefore !== TaskStatus.DONE) {
      await this.tellWhoCanStartNow(saved, user);
    }

    if (askFor) {
      const request = await approvals!.askToAssign(saved, askFor, user);
      return { ...saved, assignmentRequest: { id: request.id, approverId: request.approverId } };
    }
    return saved;
  }

  /**
   * Work handed in waits for whoever gave it out (deliverables.ts reviewerToTell, the same person who hears about
   * its documents); without this it sat in the review column until they happened to look. The source id carries the
   * moment, because work returned and handed in again is a new thing to be told. Managers see it on their home page
   * too (admin-web managerDay.ts decisionsFor). A failed delivery never undoes the hand-in.
   */
  private async tellWhoAskedForIt(task: WorkTask, user: CurrentUser) {
    const reviewer = reviewerToTell(task, user?.id ?? '');
    if (!reviewer) return;
    try {
      await this.deps.notifications.notify({
        userId: reviewer,
        organizationId: task.organizationId,
        title: `Work to check: ${task.title}`,
        titleKey: 'raised.handedIn',
        titleParams: { title: task.title },
        body: '',
        link: `/tasks/${task.id}`,
        sourceType: 'work_task_review',
        sourceId: `${task.id}:handedIn:${Date.now()}`,
      });
    } catch {
      // Deliberately silent: the work is handed in either way.
    }
  }

  /**
   * A step that finished frees the steps waiting for it (project-plan.ts startsNow): their people are told they
   * can begin, so nobody has to watch the plan for it. Not the person who just finished it, and a failed
   * delivery never undoes the completion.
   */
  private async tellWhoCanStartNow(done: WorkTask, user: CurrentUser) {
    if (!done.projectId) return;
    try {
      const steps = await this.deps.tasks.find({
        where: { projectId: done.projectId, organizationId: done.organizationId },
        select: ['id', 'status', 'dependsOnTaskId', 'assigneeId', 'title', 'organizationId'],
      });
      for (const next of startsNow(done, steps)) {
        if (!next.assigneeId || next.assigneeId === user?.id) continue;
        const ready = next as WorkTask;
        await this.deps.notifications.notify({
          userId: ready.assigneeId!,
          organizationId: ready.organizationId,
          title: `You can start: ${ready.title}`,
          titleKey: 'raised.stepReady',
          titleParams: { title: ready.title },
          body: '',
          link: `/tasks/${ready.id}`,
          sourceType: 'work_task_ready',
          sourceId: `${ready.id}:${done.id}`,
        });
      }
    } catch {
      // Deliberately silent: the step is finished either way.
    }
  }

  /**
   * Closes the red tag a finished task was raised from.
   *
   * This is the last joint of the 5S loop. Without it the link ran one way —
   * work knew its finding, but clearing the item left the tag open for ever,
   * so the map kept reporting a problem somebody had already fixed.
   *
   * Only red tags close. A task raised from an audit is verified by the next
   * audit, not by someone ticking it off.
   */
  private async closeFindingForCompletedTask(task: WorkTask, user: CurrentUser) {
    if (task.status !== TaskStatus.DONE || task.sourceType !== TaskSource.RED_TAG || !task.sourceId) {
      return;
    }

    // Across every plan the organization has, not the first one. When a
    // building had one floor plan these were the same thing; with a plan per
    // floor, looking only at the first means a tag raised upstairs is never
    // closed and nothing says why.
    const holding = await this.deps.fiveS.layoutHolding(user, (candidate) =>
      (candidate.zones ?? []).some((zone) =>
        (zone.redTags ?? []).some((redTag: Record<string, any>) => redTag.id === task.sourceId),
      ),
    );

    if (!holding) {
      return;
    }

    const closedAt = new Date().toISOString();

    await changeOne(this.deps.fiveSLayouts, { id: holding.id }, (layout) => {
      let matched = false;

      layout.zones = layout.zones.map((zone) => {
        if (!Array.isArray(zone.redTags)) {
          return zone;
        }

        let changed = false;
        const redTags = zone.redTags.map((redTag: Record<string, any>) => {
          if (redTag.id !== task.sourceId || redTag.closedAt) {
            return redTag;
          }

          changed = true;
          matched = true;
          // Only `closedAt` is set. Whether the item was disposed of or returned
          // is a decision somebody makes in the holding-area review; finishing
          // the cleanup task says the work happened, not which way it went.
          return { ...redTag, closedAt };
        });

        return changed ? { ...zone, redTags } : zone;
      });

      return matched;
    });
  }

  /**
   * Hands a finished improvement to management.
   *
   * An improvement record's action plan becomes a task somebody is given; when
   * that task is done the record moves on to management review, which is the
   * register's own next step - somebody senior confirms the cause is gone.
   * Not to closed: finishing the work says it happened, not that it worked.
   *
   * A record already past review, or no longer in the register, is left alone.
   */
  private async reviewImprovementForCompletedTask(task: WorkTask) {
    if (task.status !== TaskStatus.DONE || task.sourceType !== TaskSource.IMPROVEMENT || !task.sourceId) {
      return;
    }

    await changeOne(this.deps.guidelines, { organizationId: task.organizationId }, (register) => {
      const improvements = register.records?.improvements;
      if (!Array.isArray(improvements)) return false;

      let matched = false;
      const next = improvements.map((item: Record<string, unknown>) => {
        if (item?.id !== task.sourceId || !['open', 'in_progress'].includes(String(item.status))) {
          return item;
        }

        matched = true;
        return { ...item, status: 'management_review' };
      });
      if (!matched) return false;

      register.records = { ...register.records, improvements: next, updatedAt: new Date().toISOString() };
      return true;
    });
  }
}
