/**
 * Requests and decisions (PLAN_V2 M1, §2). Loads the organisation the rules need (departments, members,
 * administrators, who is on leave), asks approvals.ts who decides and whether a step is allowed, saves the request,
 * and tells the other side at every step. When a request is approved the change it asked for is made here, as the
 * approver: the work is given through OperationsService.updateTask (so the usual checks and notices apply), a skill
 * is written to the requester's profile through PeopleService.
 *
 * Every morning (09:00 server time, when ENABLE_DAILY_REMINDERS is on) unanswered requests are reminded once and,
 * later, moved up to an administrator (followUpAll); a committee's members who have not voted are reminded only.
 *
 * A committee step (approvals.ts): the members are fixed when the request reaches it and each is told; `approverId`
 * holds the first member, so the existing lists and indexes still find the request. Each member's approve or return
 * is a vote; the step is decided when the votes decide it (committeeOutcome).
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
  cleanCommittee,
  cleanMoves,
  committeeFor,
  committeeOutcome,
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
  StepRule,
  stepsFrom,
  Vote,
  voteRefusal,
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
import { organizationTimeZone, todayIn } from './task-completion';

type CurrentUser = { id?: string; organizationId?: string; role?: string };
type TrailStep = { approverId: string; decidedAt: string; note: string | null };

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
  'raised.committeeVote': 'The committee is asked to decide: {{title}}',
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
      this.leave.awayOn(organizationId, todayIn()),
    ]);
    const org: Organisation & { organizationId: string } = {
      organizationId,
      departments,
      people,
      admins: people.filter((person) => hasPermission(person.role, 'org:update')).map((person) => person.id),
      away: new Set([...away.map((row) => row.userId), ...onLeave]),
    };
    return org;
  }

  private async matrix(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return matrixFrom(organization?.settings);
  }

  private async steps(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return stepsFrom(organization?.settings);
  }

  /** The committee's members as the organisation set them (organization.settings.committee). */
  private async committeeMembers(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return cleanCommittee((organization?.settings?.committee as { members?: unknown } | undefined)?.members);
  }

  /**
   * Who decides a step: for one approver by rule, approvals.ts resolveApprover; for the committee, its members who
   * can decide this request, the first holding `approverId` - or, with none of them left, an administrator.
   */
  private async seat(rule: StepRule, context: { requesterId: string; targetUserId: string | null }, org: Organisation) {
    if (rule === 'committee') {
      const members = committeeFor(await this.committeeMembers(this.orgIdOf(org)), context.requesterId, org);
      if (members.length) return { approverId: members[0], originalApproverId: null, committee: members };
    }
    const single: ApproverRule = rule === 'committee' ? 'organization_admin' : rule;
    const approver = resolveApprover(single, context, org);
    if (!approver) throw apiError(ErrorCode.NoApprover);
    const first = resolveApprover(single, context, { ...org, away: new Set(), admins: [] });
    // A committee with nobody left is decided by an administrator in its place: shown as a substitute.
    const substitute = approver.substitute || rule === 'committee';
    return { approverId: approver.approverId, originalApproverId: substitute ? (first?.approverId ?? null) : null, committee: [] as string[] };
  }

  /** The organisation an Organisation was loaded for; set by organisation(). */
  private orgIdOf(org: Organisation) {
    return (org as Organisation & { organizationId?: string }).organizationId ?? '';
  }

  /** Tells whoever decides the current step: its approver, or every committee member. */
  private async tellDeciders(request: ApprovalRequest, titleKey: string, body = '') {
    if (request.committee?.length) {
      for (const member of request.committee) await this.tell(member, request, 'raised.committeeVote', body, member);
    } else {
      await this.tell(request.approverId, request, titleKey, body);
    }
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
    const { payload, subject, targetUserId } = await this.requestContent(type, input, user, me.organizationId);

    const waiting = (await this.requests.find({ where: { requesterId: me.id, type, status: 'submitted', organizationId: me.organizationId } })).find(
      (row) => JSON.stringify(row.payload) === JSON.stringify(payload),
    );
    if (waiting) return waiting;

    const [org, matrix, steps] = await Promise.all([this.organisation(me.organizationId), this.matrix(me.organizationId), this.steps(me.organizationId)]);
    // The first step decides first: the earlier step if the organisation set one, else the matrix's approver.
    const chain = chainFor(type, matrix, steps);
    const seat = await this.seat(chain[0], { requesterId: me.id, targetUserId }, org);

    const saved = await this.requests.save(
      this.requests.create({
        organizationId: me.organizationId,
        type,
        status: 'submitted',
        requesterId: me.id,
        approverId: seat.approverId,
        originalApproverId: seat.originalApproverId,
        committee: seat.committee,
        votes: [],
        payload,
        subject,
        reason,
        submittedAt: new Date(),
        chain,
        stage: 0,
        trail: [],
      }),
    );
    await this.tellDeciders(saved, 'raised.requestReceived', reason);
    return saved;
  }

  /**
   * What a request of each type carries, checked: its payload, the subject it
   * is listed under, and - for a reassignment - the person it is about.
   * Kept out of create(), which only decides who is asked and saves it.
   */
  private async requestContent(
    type: RequestType,
    input: Record<string, unknown>,
    user: CurrentUser,
    organizationId: string,
  ): Promise<{ payload: Record<string, unknown>; subject: string; targetUserId: string | null }> {
    if (type === 'skill') {
      const skill = cleanSkillRequest(input);
      if (!skill) throw apiError(ErrorCode.ValidationFailed, 'skill');
      return { payload: skill, subject: `${skill.name} ${skill.level}/5`, targetUserId: null };
    } else if (type === 'credit_spend') {
      // Made only by DevelopmentService.askToSpend, which has checked the balance.
      const amount = Math.round(Number(input?.amount));
      const title = typeof input?.title === 'string' ? input.title.trim().slice(0, 160) : '';
      if (!title || !(amount > 0)) throw apiError(ErrorCode.ValidationFailed, 'amount');
      return { payload: { title, amount }, subject: String(input?.subject ?? title).slice(0, 300), targetUserId: null };
    } else if (type === 'promotion') {
      // Made only by CareerService.apply, once every requirement of the target is met.
      const position = typeof input?.position === 'string' ? input.position : '';
      if (!position) throw apiError(ErrorCode.ValidationFailed, 'position');
      return { payload: { position }, subject: String(input?.subject ?? position).slice(0, 300), targetUserId: null };
    } else if (type === 'org_change') {
      // A map draft: only somebody who manages people drafts one; the moves are checked against this organisation.
      if (!hasPermission(user.role, 'people:update')) throw apiError(ErrorCode.AccessDenied);
      const moves = cleanMoves(input?.moves);
      if (!moves) throw apiError(ErrorCode.ValidationFailed, 'moves');
      const people = await this.users.find({ where: { organizationId: organizationId, isActive: true }, select: ['id', 'firstName', 'lastName'] });
      const nameOf = new Map(people.map((person) => [person.id, `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim()]));
      if (moves.some((move) => !nameOf.has(move.userId))) throw apiError(ErrorCode.ValidationFailed, 'moves');
      // The people moved, by name: the subject is stored once and read in either language, so it carries no English words.
      const names = moves.map((move) => nameOf.get(move.userId)).slice(0, 5).join(', ');
      const subject = `${names}${moves.length > 5 ? ` +${moves.length - 5}` : ''}`.slice(0, 300);
      return { payload: { moves }, subject, targetUserId: null };
    } else if (type === 'job_grade') {
      // Made only by SkillsService.proposeGrade, which has checked the position and worked out the score.
      const positionKey = typeof input?.positionKey === 'string' ? input.positionKey : '';
      if (!positionKey) throw apiError(ErrorCode.ValidationFailed, 'position');
      return { payload: { positionKey }, subject: String(input?.subject ?? positionKey).slice(0, 300), targetUserId: null };
    } else {
      const taskId = typeof input?.taskId === 'string' ? input.taskId : '';
      const assigneeId = typeof input?.assigneeId === 'string' ? input.assigneeId : '';
      const task = taskId ? await this.tasks.findOne({ where: { id: taskId, organizationId: organizationId } }) : null;
      if (!task) throw apiError(ErrorCode.ResourceNotFound, 'Task');
      const assignee = assigneeId
        ? await this.users.findOne({ where: { id: assigneeId, organizationId: organizationId, isActive: true }, select: ['id'] })
        : null;
      if (!assignee) throw apiError(ErrorCode.ValidationFailed, 'assigneeId');
      return { payload: { taskId: task.id, assigneeId: assignee.id }, subject: task.title.slice(0, 300), targetUserId: assignee.id };
    }

  }

  /**
   * The viewer's own requests, and those waiting for (or decided by) them - a committee's included for each member.
   * `waitingForMe` counts what still needs the viewer: a committee request they have voted on does not.
   */
  async list(user: CurrentUser) {
    const me = this.me(user);
    const [mine, direct, committee] = await Promise.all([
      this.requests.find({ where: { organizationId: me.organizationId, requesterId: me.id }, order: { submittedAt: 'DESC' }, take: 100 }),
      this.requests.find({ where: { organizationId: me.organizationId, approverId: me.id }, order: { submittedAt: 'DESC' }, take: 100 }),
      this.requests
        .createQueryBuilder('request')
        .where('request.organization_id = :organizationId', { organizationId: me.organizationId })
        .andWhere('request.committee @> :member::jsonb', { member: JSON.stringify([me.id]) })
        .orderBy('request.submitted_at', 'DESC')
        .take(100)
        .getMany(),
    ]);
    const toMe = [...new Map([...direct, ...committee].map((row) => [row.id, row])).values()].sort(
      (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime(),
    );
    const needsMe = (row: ApprovalRequest) =>
      row.status === 'submitted' && (row.committee?.length ? row.committee.includes(me.id) && !row.votes?.some((vote) => vote.userId === me.id) : true);
    return { mine, toMe, waitingForMe: toMe.filter(needsMe).length };
  }

  private async one(id: string, user: CurrentUser) {
    const me = this.me(user);
    const request = await this.requests.findOne({ where: { id, organizationId: me.organizationId } });
    const involved = request && (request.requesterId === me.id || request.approverId === me.id || request.committee?.includes(me.id));
    if (!involved) throw apiError(ErrorCode.ResourceNotFound, 'Request');
    return { me, request: request! };
  }

  /**
   * Passes an approved earlier step on to the next one's approver; null when there is nobody new to ask - the next
   * step falls to somebody who already approved - so this approval is the last one needed.
   */
  private async passOn(request: ApprovalRequest, approvals: TrailStep[], organizationId: string) {
    const trail = [...(request.trail ?? []), ...approvals];
    const stage = (request.stage ?? 0) + 1;
    const targetUserId = typeof request.payload?.assigneeId === 'string' ? request.payload.assigneeId : null;
    const org = await this.organisation(organizationId);
    const next = await this.seat(request.chain[stage] as StepRule, { requesterId: request.requesterId, targetUserId }, org);
    if (!next.committee.length && trail.some((step) => step.approverId === next.approverId)) return null;
    Object.assign(request, {
      trail,
      stage,
      approverId: next.approverId,
      originalApproverId: next.originalApproverId,
      committee: next.committee,
      votes: [],
      stageStartedAt: new Date(),
      remindedAt: null,
      escalatedAt: null,
    });
    const saved = await this.requests.save(request);
    await this.tellDeciders(saved, 'raised.requestReceived', saved.reason);
    return saved;
  }

  /** Records a member's vote; returns the votes that decide the step, or null while it is still open. */
  private vote(request: ApprovalRequest, actorId: string, choice: Vote['vote'], note: string | null) {
    request.votes = [...(request.votes ?? []), { userId: actorId, vote: choice, note, at: new Date().toISOString() }];
    const outcome = committeeOutcome(request.committee, request.votes);
    return outcome === choice ? request.votes.filter((vote) => vote.vote === choice) : null;
  }

  /**
   * Approves. On an earlier step the request passes on to the next step's approver; on the last the change asked for
   * is made, as the approver. If the change fails the request stays waiting.
   */
  async approve(id: string, note: string | undefined, user: CurrentUser) {
    const { me, request } = await this.one(id, user);
    const cleanNote = typeof note === 'string' && note.trim() ? note.trim().slice(0, 2000) : null;
    let approvals: TrailStep[];
    if (request.committee?.length) {
      // A committee member's vote; the step is decided only once a majority approved.
      const refusal = voteRefusal(request, me.id, 'approve');
      if (refusal) refuse(refusal);
      const decided = this.vote(request, me.id, 'approve', cleanNote);
      if (!decided) return this.requests.save(request);
      approvals = decided.map((vote) => ({ approverId: vote.userId, decidedAt: vote.at, note: vote.note }));
    } else {
      const refusal = decisionRefusal(request, me.id, 'approve');
      if (refusal) refuse(refusal);
      approvals = [{ approverId: me.id, decidedAt: new Date().toISOString(), note: cleanNote }];
    }
    if (!isLastStep(request)) {
      const passed = await this.passOn(request, approvals, me.organizationId);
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
    request.trail = [...(request.trail ?? []), ...approvals];
    const saved = await this.requests.save(request);
    await this.tell(saved.requesterId, saved, 'raised.requestApproved', saved.decisionNote ?? '');
    return saved;
  }

  async returnRequest(id: string, note: string | undefined, user: CurrentUser) {
    const { me, request } = await this.one(id, user);
    let decisionNote = (note ?? '').trim().slice(0, 2000);
    if (request.committee?.length) {
      // A vote to return; the request goes back only once a majority can no longer approve it, with every reason.
      const refusal = voteRefusal(request, me.id, 'return', note);
      if (refusal) refuse(refusal);
      const decided = this.vote(request, me.id, 'return', decisionNote);
      if (!decided) return this.requests.save(request);
      decisionNote = decided.map((vote) => vote.note).filter(Boolean).join('\n').slice(0, 2000);
    } else {
      const refusal = decisionRefusal(request, me.id, 'return', note);
      if (refusal) refuse(refusal);
    }
    if (request.type === 'job_grade') {
      await this.moduleRef.get(SkillsService, { strict: false }).returnGrade(String(request.payload.positionKey), user);
    }
    request.status = 'returned';
    request.decidedBy = me.id;
    request.decidedAt = new Date();
    request.decisionNote = decisionNote;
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

  /** The committee: its members, with names for the settings screen. */
  async getCommittee(user: CurrentUser) {
    const { organizationId } = this.me(user);
    const members = await this.committeeMembers(organizationId);
    const people = members.length
      ? await this.users.find({ where: members.map((id) => ({ id, organizationId })), select: ['id', 'firstName', 'lastName', 'isActive'] })
      : [];
    const byId = new Map(people.map((person) => [person.id, person]));
    return {
      members: members
        .filter((id) => byId.has(id))
        .map((id) => ({ id, name: `${byId.get(id)!.firstName ?? ''} ${byId.get(id)!.lastName ?? ''}`.trim(), active: byId.get(id)!.isActive !== false })),
    };
  }

  /**
   * Sets the members: ids of this organisation's active people (approvals.ts cleanCommittee). Requests already at
   * a committee step keep the members they had.
   */
  async setCommittee(input: { members?: unknown }, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const members = cleanCommittee(input?.members);
    if (members.length) {
      const found = await this.users.count({ where: members.map((id) => ({ id, organizationId, isActive: true })) });
      if (found !== members.length) throw apiError(ErrorCode.ValidationFailed, 'members');
    }
    await setOrganizationSetting(this.organizations, organizationId, 'committee', { members });
    return this.getCommittee(user);
  }

  async setMatrix(input: Record<string, unknown>, user: CurrentUser) {
    const { organizationId } = this.me(user);
    const matrix = matrixFrom({ approvals: input });
    // Only this key, in one statement: other settings saved meanwhile stay (organization-settings.ts).
    await setOrganizationSetting(this.organizations, organizationId, 'approvals', matrix);
    return matrix;
  }

  @Cron('0 0 9 * * *', { name: 'approval-follow-up', timeZone: organizationTimeZone() })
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
        // A committee: only the members who have not voted yet.
        const toRemind = request.committee?.length
          ? request.committee.filter((member) => !request.votes?.some((vote) => vote.userId === member))
          : [request.approverId];
        for (const member of toRemind) await this.tell(member, request, 'raised.requestReminder', '', member);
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
  private async tell(userId: string, request: ApprovalRequest, titleKey: string, body = '', recipient = request.approverId) {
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
        // One per request, step and person: a committee's members are each told once.
        sourceId: `${request.id}:${titleKey}:${recipient}:${request.stage ?? 0}`,
      });
    } catch {
      // The request stands either way.
    }
  }
}

