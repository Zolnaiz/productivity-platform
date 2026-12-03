/**
 * Requests and decisions (PLAN_V2 M1, §2). Loads the organisation the rules need (departments, members,
 * administrators, who is on leave), asks approvals.ts who decides and whether a step is allowed, saves the request,
 * and tells the other side at every step. When a request is approved the change it asked for is made here, as the
 * approver: the work is given through OperationsService.updateTask (so the usual checks and notices apply), a skill
 * is written to the requester's profile through PeopleService.
 *
 * Every morning (09:00 server time, when ENABLE_DAILY_REMINDERS is on) unanswered requests are reminded once and,
 * later, moved up to an administrator (followUpAll).
 *
 * OperationsService asks `needsRequest` and `askToAssign` before giving work across departments. To avoid a circular
 * constructor, this service reaches OperationsService through the module only when a request is approved.
 */
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModuleRef } from '@nestjs/core';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import {
  ApproverRule,
  cancelRefusal,
  chainFor,
  cleanMoves,
  cleanSkillRequest,
  crossesUnits,
  decisionRefusal,
  DecisionRefusal,
  followUp,
  isLastStep,
  matrixFrom,
  Organisation,
  REQUEST_TYPES,
  RequestType,
  resolveApprover,
  stepsFrom,
} from './approvals';
import { ApprovalRequest } from './entities/approval-request.entity';
import { OrgService } from './org.service';
import { Department } from './entities/department.entity';
import { PersonProfile } from './entities/people.entity';
import { WorkTask } from './entities/task.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { NotificationsService } from './notifications.service';
import { setOrganizationSetting } from './organization-settings';
import { OperationsService } from './operations.service';
import { LeaveService } from './leave.service';
import { PeopleService } from './people.service';
import { SkillsService } from './skills.service';
import { CareerService } from './career.service';
import { DevelopmentService } from './development.service';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

const refuse = (refusal: DecisionRefusal): never => {
  switch (refusal) {
    case 'self':
      throw apiError(ErrorCode.SelfReview);
    case 'not_yours':
      throw apiError(ErrorCode.AccessDenied);
    case 'note_required':
      throw apiError(ErrorCode.ValidationFailed, 'note');
    default:
      throw apiError(ErrorCode.RequestState);
  }
};

const wording: Record<string, string> = {
  'raised.requestReceived': 'Request to decide: {{title}}',
  'raised.requestApproved': 'Your request was approved: {{title}}',
  'raised.requestReturned': 'Your request was returned: {{title}}',
  'raised.requestReminder': 'Still waiting for your decision: {{title}}',
  'raised.requestEscalated': 'A request moved to you: {{title}}',
};

@Injectable()
export class ApprovalsService {
  private readonly logger = new Logger(ApprovalsService.name);

  constructor(
    @InjectRepository(ApprovalRequest) private readonly requests: Repository<ApprovalRequest>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    private readonly notifications: NotificationsService,
    private readonly people: PeopleService,
    private readonly leave: LeaveService,
    private readonly moduleRef: ModuleRef,
    private readonly config: ConfigService,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId, role: user.role };
  }

  /** Departments, active members, administrators and who is on leave, for one organisation. */
  async organisation(organizationId: string): Promise<Organisation> {
    const [departments, people, away, onLeave] = await Promise.all([
      this.departments.find({ where: { organizationId }, select: ['id', 'managerId'] }),
      this.users.find({ where: { organizationId, isActive: true }, select: ['id', 'departmentId', 'role', 'isActive'], order: { createdAt: 'ASC' } }),
      this.profiles.find({ where: { organizationId, weeklyCapacityHours: 0 }, select: ['userId'] }),
      // On leave today counts as away too: the request goes to a substitute rather than wait for their return.
      this.leave.awayOn(organizationId, new Date().toISOString().slice(0, 10)),
    ]);
    return {
      departments,
      people,
      admins: people.filter((person) => hasPermission(person.role, 'org:update')).map((person) => person.id),
      away: new Set([...away.map((row) => row.userId), ...onLeave]),
    };
  }

  private async matrix(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return matrixFrom(organization?.settings);
  }

  private async steps(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return stepsFrom(organization?.settings);
  }

  /** Whether giving work to `assigneeId` must be asked for (approvals.ts crossesUnits). */
  async needsRequest(assigneeId: string | null | undefined, user: CurrentUser) {
    if (!assigneeId || !user?.id || !user.organizationId) return false;
    const org = await this.organisation(user.organizationId);
    return crossesUnits({ id: user.id, isAdmin: hasPermission(user.role, 'org:update') }, assigneeId, org);
  }

  /** Asks the other department's manager to let `assigneeId` take `task`. */
  askToAssign(task: WorkTask, assigneeId: string, user: CurrentUser, type: RequestType = 'cross_unit_task') {
    return this.create(type, { taskId: task.id, assigneeId }, user);
  }

  /**
   * Makes a request. Asked again while the same one waits, the waiting one is returned rather than a second sent.
   * `input` is {taskId, assigneeId, reason} for work and {name, level, reason} for a skill.
   */
  async create(type: RequestType, input: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    if (!REQUEST_TYPES.includes(type)) throw apiError(ErrorCode.ValidationFailed, 'type');
    const reason = typeof input?.reason === 'string' ? input.reason.trim().slice(0, 1000) : '';
    let payload: Record<string, unknown>;
    let subject: string;
    let targetUserId: string | null = null;

    if (type === 'skill') {
      const skill = cleanSkillRequest(input);
      if (!skill) throw apiError(ErrorCode.ValidationFailed, 'skill');
      payload = skill;
      subject = `${skill.name} ${skill.level}/5`;
    } else if (type === 'credit_spend') {
      // Made only by DevelopmentService.askToSpend, which has checked the balance.
      const amount = Math.round(Number(input?.amount));
      const title = typeof input?.title === 'string' ? input.title.trim().slice(0, 160) : '';
      if (!title || !(amount > 0)) throw apiError(ErrorCode.ValidationFailed, 'amount');
      payload = { title, amount };
      subject = String(input?.subject ?? title).slice(0, 300);
    } else if (type === 'promotion') {
      // Made only by CareerService.apply, once every requirement of the target is met.
      const position = typeof input?.position === 'string' ? input.position : '';
      if (!position) throw apiError(ErrorCode.ValidationFailed, 'position');
      payload = { position };
      subject = String(input?.subject ?? position).slice(0, 300);
    } else if (type === 'org_change') {
      // A map draft: only somebody who manages people drafts one; the moves are checked against this organisation.
      if (!hasPermission(user.role, 'people:update')) throw apiError(ErrorCode.AccessDenied);
      const moves = cleanMoves(input?.moves);
      if (!moves) throw apiError(ErrorCode.ValidationFailed, 'moves');
      const people = await this.users.find({ where: { organizationId: me.organizationId, isActive: true }, select: ['id', 'firstName', 'lastName'] });
      const nameOf = new Map(people.map((person) => [person.id, `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim()]));
      if (moves.some((move) => !nameOf.has(move.userId))) throw apiError(ErrorCode.ValidationFailed, 'moves');
      payload = { moves };
      const names = moves.map((move) => nameOf.get(move.userId)).slice(0, 5).join(', ');
      subject = `${moves.length} ${moves.length === 1 ? 'move' : 'moves'}: ${names}${moves.length > 5 ? ', …' : ''}`.slice(0, 300);
    } else if (type === 'job_grade') {
      // Made only by SkillsService.proposeGrade, which has checked the position and worked out the score.
      const positionKey = typeof input?.positionKey === 'string' ? input.positionKey : '';
      if (!positionKey) throw apiError(ErrorCode.ValidationFailed, 'position');
      payload = { positionKey };
      subject = String(input?.subject ?? positionKey).slice(0, 300);
    } else {
      const taskId = typeof input?.taskId === 'string' ? input.taskId : '';
      const assigneeId = typeof input?.assigneeId === 'string' ? input.assigneeId : '';
      const task = taskId ? await this.tasks.findOne({ where: { id: taskId, organizationId: me.organizationId } }) : null;
      if (!task) throw apiError(ErrorCode.ResourceNotFound, 'Task');
      const assignee = assigneeId
        ? await this.users.findOne({ where: { id: assigneeId, organizationId: me.organizationId, isActive: true }, select: ['id'] })
        : null;
      if (!assignee) throw apiError(ErrorCode.ValidationFailed, 'assigneeId');
      payload = { taskId: task.id, assigneeId: assignee.id };
      subject = task.title.slice(0, 300);
      targetUserId = assignee.id;
    }

    const waiting = (await this.requests.find({ where: { requesterId: me.id, type, status: 'submitted', organizationId: me.organizationId } })).find(
      (row) => JSON.stringify(row.payload) === JSON.stringify(payload),
    );
    if (waiting) return waiting;

    const [org, matrix, steps] = await Promise.all([this.organisation(me.organizationId), this.matrix(me.organizationId), this.steps(me.organizationId)]);
    // The first step decides first: the earlier step if the organisation set one, else the matrix's approver.
    const chain = chainFor(type, matrix, steps);
    const approver = resolveApprover(chain[0], { requesterId: me.id, targetUserId }, org);
    if (!approver) throw apiError(ErrorCode.NoApprover);
    const first = resolveApprover(chain[0], { requesterId: me.id, targetUserId }, { ...org, away: new Set(), admins: [] });

    const saved = await this.requests.save(
      this.requests.create({
        organizationId: me.organizationId,
        type,
        status: 'submitted',
        requesterId: me.id,
        approverId: approver.approverId,
        originalApproverId: approver.substitute ? (first?.approverId ?? null) : null,
        payload,
        subject,
        reason,
        submittedAt: new Date(),
        chain,
        stage: 0,
        trail: [],
      }),
    );
    await this.tell(saved.approverId, saved, 'raised.requestReceived', reason);
    return saved;
  }

  /** The viewer's own requests, and those waiting for (or decided by) them. */
  async list(user: CurrentUser) {
    const me = this.me(user);
    const [mine, toMe] = await Promise.all([
      this.requests.find({ where: { organizationId: me.organizationId, requesterId: me.id }, order: { submittedAt: 'DESC' }, take: 100 }),
      this.requests.find({ where: { organizationId: me.organizationId, approverId: me.id }, order: { submittedAt: 'DESC' }, take: 100 }),
    ]);
    return { mine, toMe, waitingForMe: toMe.filter((row) => row.status === 'submitted').length };
  }

  private async one(id: string, user: CurrentUser) {
    const me = this.me(user);
    const request = await this.requests.findOne({ where: { id, organizationId: me.organizationId } });
    if (!request || (request.requesterId !== me.id && request.approverId !== me.id)) {
      throw apiError(ErrorCode.ResourceNotFound, 'Request');
    }
    return { me, request };
  }

  /**
   * Passes an approved earlier step on to the next one's approver; null when there is nobody new to ask - the next
   * step falls to somebody who already approved - so this approval is the last one needed.
   */
  private async passOn(request: ApprovalRequest, me: { id: string; organizationId: string }, note: string | null) {
    const trail = [...(request.trail ?? []), { approverId: me.id, decidedAt: new Date().toISOString(), note }];
    const stage = (request.stage ?? 0) + 1;
    const targetUserId = typeof request.payload?.assigneeId === 'string' ? request.payload.assigneeId : null;
    const org = await this.organisation(me.organizationId);
    const next = resolveApprover(request.chain[stage] as ApproverRule, { requesterId: request.requesterId, targetUserId }, org);
    if (!next) throw apiError(ErrorCode.NoApprover);
    if (trail.some((step) => step.approverId === next.approverId)) return null;
    const first = resolveApprover(request.chain[stage] as ApproverRule, { requesterId: request.requesterId, targetUserId }, { ...org, away: new Set(), admins: [] });
    Object.assign(request, {
      trail,
      stage,
      approverId: next.approverId,
      originalApproverId: next.substitute ? (first?.approverId ?? null) : null,
      stageStartedAt: new Date(),
      remindedAt: null,
      escalatedAt: null,
    });
    const saved = await this.requests.save(request);
    await this.tell(saved.approverId, saved, 'raised.requestReceived', saved.reason);
    return saved;
  }

  /**
   * Approves. On an earlier step the request passes on to the next step's approver; on the last the change asked for
   * is made, as the approver. If the change fails the request stays waiting.
   */
  async approve(id: string, note: string | undefined, user: CurrentUser) {
    const { me, request } = await this.one(id, user);
    const refusal = decisionRefusal(request, me.id, 'approve');
    if (refusal) refuse(refusal);
    const cleanNote = typeof note === 'string' && note.trim() ? note.trim().slice(0, 2000) : null;
    if (!isLastStep(request)) {
      const passed = await this.passOn(request, me, cleanNote);
      if (passed) return passed;
    }

    if (request.type === 'skill') {
      await this.people.grantSkill(request.requesterId, request.payload as { name: string; level: number }, user);
    } else if (request.type === 'credit_spend') {
      const { title, amount } = request.payload as { title: string; amount: number };
      await this.moduleRef.get(DevelopmentService, { strict: false }).spend(request.requesterId, request.id, title, Number(amount), user);
    } else if (request.type === 'promotion') {
      await this.moduleRef.get(CareerService, { strict: false }).promote(request.requesterId, String(request.payload.position), user);
    } else if (request.type === 'org_change') {
      // The administrator makes the drafted moves, one at a time, as the map would; a place removed since stops it.
      const org = this.moduleRef.get(OrgService, { strict: false });
      for (const move of (request.payload as { moves: Array<{ userId: string; departmentId: string | null; teamId: string | null }> }).moves) {
        await org.movePerson(move.userId, move.teamId ? { teamId: move.teamId } : { departmentId: move.departmentId }, user);
      }
    } else if (request.type === 'job_grade') {
      const skills = this.moduleRef.get(SkillsService, { strict: false });
      await skills.approveGrade(String(request.payload.positionKey), user);
    } else {
      const operations = this.moduleRef.get(OperationsService, { strict: false });
      const { taskId, assigneeId } = request.payload as { taskId: string; assigneeId: string };
      // The approver gives the work: within their own department, or past the limit with an administrator's right.
      await operations.updateTask(taskId, { assigneeId }, { ...user, approvedRequest: true } as CurrentUser);
    }

    request.status = 'approved';
    request.decidedBy = me.id;
    request.decidedAt = new Date();
    request.decisionNote = cleanNote;
    request.trail = [...(request.trail ?? []), { approverId: me.id, decidedAt: request.decidedAt.toISOString(), note: cleanNote }];
    const saved = await this.requests.save(request);
    await this.tell(saved.requesterId, saved, 'raised.requestApproved', saved.decisionNote ?? '');
    return saved;
  }

  async returnRequest(id: string, note: string | undefined, user: CurrentUser) {
    const { me, request } = await this.one(id, user);
    const refusal = decisionRefusal(request, me.id, 'return', note);
    if (refusal) refuse(refusal);
    if (request.type === 'job_grade') {
      await this.moduleRef.get(SkillsService, { strict: false }).returnGrade(String(request.payload.positionKey), user);
    }
    request.status = 'returned';
    request.decidedBy = me.id;
    request.decidedAt = new Date();
    request.decisionNote = (note ?? '').trim().slice(0, 2000);
    const saved = await this.requests.save(request);
    await this.tell(saved.requesterId, saved, 'raised.requestReturned', saved.decisionNote ?? '');
    return saved;
  }

  async cancel(id: string, user: CurrentUser) {
    const { me, request } = await this.one(id, user);
    const refusal = cancelRefusal(request, me.id);
    if (refusal) refuse(refusal);
    request.status = 'cancelled';
    request.decidedAt = new Date();
    return this.requests.save(request);
  }

  /** The organisation's matrix, for the settings screen. */
  async getMatrix(user: CurrentUser) {
    return this.matrix(this.me(user).organizationId);
  }

  /** The earlier step of each type, if any, for the settings screen. */
  async getSteps(user: CurrentUser) {
    return this.steps(this.me(user).organizationId);
  }

  async setSteps(input: Record<string, unknown>, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const steps = stepsFrom({ approvalSteps: input });
    await setOrganizationSetting(this.organizations, organizationId, 'approvalSteps', steps);
    return steps;
  }

  async setMatrix(input: Record<string, unknown>, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const matrix = matrixFrom({ approvals: input });
    // Only this key, in one statement: other settings saved meanwhile stay (organization-settings.ts).
    await setOrganizationSetting(this.organizations, organizationId, 'approvals', matrix);
    return matrix;
  }

  @Cron('0 0 9 * * *', { name: 'approval-follow-up' })
  async scheduledFollowUp() {
    if (!this.config.get<boolean>('ENABLE_DAILY_REMINDERS', true)) return;
    try {
      await this.followUpAll(new Date());
    } catch (error) {
      this.logger.error(`approval follow-up failed: ${(error as Error).message}`);
    }
  }

  /**
   * Every waiting request: reminded once after REMIND_AFTER_DAYS, moved up once after ESCALATE_AFTER_DAYS to an
   * administrator other than the requester and the current approver. Returns what was done, for the logs and tests.
   */
  async followUpAll(now: Date) {
    const waiting = await this.requests.find({ where: { status: 'submitted' } });
    let reminded = 0;
    let escalated = 0;
    const orgs = new Map<string, Organisation>();
    for (const request of waiting) {
      const step = followUp(request, now);
      if (step === 'remind') {
        request.remindedAt = now;
        await this.requests.save(request);
        await this.tell(request.approverId, request, 'raised.requestReminder');
        reminded += 1;
      } else if (step === 'escalate') {
        const org = orgs.get(request.organizationId) ?? (await this.organisation(request.organizationId));
        orgs.set(request.organizationId, org);
        const up = org.admins.find((id) => id !== request.requesterId && id !== request.approverId && !org.away.has(id));
        request.escalatedAt = now;
        if (up) {
          request.originalApproverId = request.originalApproverId ?? request.approverId;
          request.approverId = up;
          await this.tell(up, request, 'raised.requestEscalated');
          escalated += 1;
        }
        await this.requests.save(request);
      }
    }
    return { reminded, escalated };
  }

  /** One notification per step; a failed delivery never undoes the request. */
  private async tell(userId: string, request: ApprovalRequest, titleKey: string, body = '') {
    try {
      await this.notifications.notify({
        userId,
        organizationId: request.organizationId,
        title: wording[titleKey].replace('{{title}}', request.subject),
        titleKey,
        titleParams: { title: request.subject },
        body,
        link: '/requests',
        sourceType: 'approval_request',
        sourceId: `${request.id}:${titleKey}:${request.approverId}`,
      });
    } catch {
      // The request stands either way.
    }
  }
}

