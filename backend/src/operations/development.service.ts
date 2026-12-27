/**
 * Development (PLAN_V2 M8): IDP goals and the credit ledger. Rules: development.ts.
 *
 * IDP: a person and their manager (people:update) add goals - suggested from the person's skill gaps - move them
 * along and write the outcome; only a manager verifies, and a verified formal goal earns its credits once.
 *
 * Credits are awarded by `award(month)`: every member's on-time month, full month of logs, ideas put in place and
 * years of work, each under a unique ledger key, so running it twice (or the scheduler and an administrator at once)
 * awards nothing twice. The scheduler runs it on the 1st for the month before; an administrator may run it by hand.
 * Spending is a request (approvals.ts credit_spend); approved, it becomes a negative line. An administrator may grant
 * (a certificate, say) or reverse a line - by adding the opposite line, never by editing.
 */
import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, LessThanOrEqual, Not, Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { ApprovalsService } from './approvals.service';
import {
  cleanGoal,
  creditBalance,
  CreditRules,
  creditRulesFrom,
  learningMix,
  onTimeMonth,
  suggestGoals,
  TARGET_MIX,
  underCap,
  workingDays,
  yearsWorked,
} from './development';
import { CreditEntry, DevelopmentGoal } from './entities/development.entity';
import { Idea, IdeaStatus } from './entities/idea.entity';
import { PersonProfile } from './entities/people.entity';
import { PositionRequirement } from './entities/skill.entity';
import { TaskStatus, WorkTask } from './entities/task.entity';
import { WorkLog } from './entities/work-log.entity';
import { periodDays } from './performance';
import { clockFrom } from './organization-clock';
import { gapsFor, positionKey } from './skills';
import { dayOf, finishedOnTime, monthOf, organizationTimeZone, todayIn } from './task-completion';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

const isUniqueViolation = (error: unknown) => (error as { code?: string })?.code === '23505';

@Injectable()
export class DevelopmentService {
  private readonly logger = new Logger(DevelopmentService.name);

  constructor(
    @InjectRepository(DevelopmentGoal) private readonly goals: Repository<DevelopmentGoal>,
    @InjectRepository(CreditEntry) private readonly ledger: Repository<CreditEntry>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(PositionRequirement) private readonly positions: Repository<PositionRequirement>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(WorkLog) private readonly logs: Repository<WorkLog>,
    @InjectRepository(Idea) private readonly ideas: Repository<Idea>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    // approvals.service.ts reaches back here to spend approved credits: resolved late.
    @Inject(forwardRef(() => ApprovalsService)) private readonly approvals: ApprovalsService,
    private readonly config: ConfigService,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId, isManager: hasPermission(user.role, 'people:update'), isAdmin: hasPermission(user.role, 'org:update') };
  }

  private async person(userId: string | undefined, user: CurrentUser) {
    const me = this.me(user);
    const id = userId || me.id;
    if (id !== me.id && !me.isManager) throw apiError(ErrorCode.AccessDenied);
    const member = await this.users.findOne({ where: { id, organizationId: me.organizationId }, select: ['id', 'position', 'createdAt'] });
    if (!member) throw apiError(ErrorCode.ResourceNotFound, 'User');
    return { me, member };
  }

  private async rules(organizationId: string): Promise<CreditRules> {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return creditRulesFrom(organization?.settings);
  }

  // ── IDP ──────────────────────────────────────────────────────────────────

  /** A person's goals, their mix against 70-20-10, and goals suggested from their skill gaps that are not yet planned. */
  async plan(userId: string | undefined, user: CurrentUser) {
    const { me, member } = await this.person(userId, user);
    const [goals, profile, position] = await Promise.all([
      this.goals.find({ where: { organizationId: me.organizationId, userId: member.id }, order: { createdAt: 'ASC' } }),
      this.profiles.findOne({ where: { organizationId: me.organizationId, userId: member.id }, select: ['skills'] }),
      this.positions.findOne({ where: { organizationId: me.organizationId, positionKey: positionKey(member.position) } }),
    ]);
    const gaps = gapsFor(profile?.skills ?? [], position?.requirements ?? []);
    const planned = new Set(goals.map((goal) => `${goal.skill.toLowerCase()}:${goal.kind}`));
    return {
      userId: member.id,
      goals,
      mix: learningMix(goals),
      targetMix: TARGET_MIX,
      suggestions: suggestGoals(gaps).filter((goal) => !planned.has(`${goal.skill.toLowerCase()}:${goal.kind}`)),
    };
  }

  async addGoal(userId: string | undefined, input: Record<string, unknown>, user: CurrentUser) {
    const { me, member } = await this.person(userId, user);
    const goal = cleanGoal(input);
    if ('invalid' in goal) throw apiError(ErrorCode.ValidationFailed, goal.invalid);
    await this.goals.save(this.goals.create({ ...goal, organizationId: me.organizationId, userId: member.id, createdBy: me.id, status: 'planned', outcome: '' }));
    return this.plan(member.id, user);
  }

  /** Moves a goal along or writes its outcome (the person or a manager); verifies it (a manager, never their own). */
  async updateGoal(id: string, change: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    const goal = await this.goals.findOne({ where: { id, organizationId: me.organizationId } });
    if (!goal || (goal.userId !== me.id && !me.isManager)) throw apiError(ErrorCode.ResourceNotFound, 'Goal');
    if (change.remove === true) {
      await this.goals.softRemove(goal);
      return this.plan(goal.userId, user);
    }
    if (typeof change.status === 'string' && ['planned', 'in_progress', 'done'].includes(change.status)) {
      goal.status = change.status;
      if (change.status !== 'done') {
        goal.verifiedBy = null;
        goal.verifiedAt = null;
      }
    }
    if (typeof change.outcome === 'string') goal.outcome = change.outcome.trim().slice(0, 2000);
    if (change.verified === true) {
      if (!me.isManager || goal.userId === me.id) throw apiError(ErrorCode.AccessDenied);
      if (goal.status !== 'done') throw apiError(ErrorCode.RequestState);
      goal.verifiedBy = me.id;
      goal.verifiedAt = new Date();
    }
    const saved = await this.goals.save(goal);
    // Finished formal training, confirmed by a manager, earns its credits - once, whatever happens to the goal after.
    if (saved.kind === 'formal' && saved.verifiedBy) {
      const rules = await this.rules(me.organizationId);
      await this.earn(me.organizationId, saved.userId, 'training', `training:${saved.id}`, rules.training, todayIn(), rules, `${saved.skill}`);
    }
    return this.plan(goal.userId, user);
  }

  // ── Credits ──────────────────────────────────────────────────────────────

  /** A person's ledger, newest first, with the balance and the rules it follows. */
  async credits(userId: string | undefined, user: CurrentUser) {
    const { me, member } = await this.person(userId, user);
    const [lines, rules] = await Promise.all([
      this.ledger.find({ where: { organizationId: me.organizationId, userId: member.id }, order: { on: 'DESC', createdAt: 'DESC' } }),
      this.rules(me.organizationId),
    ]);
    return { userId: member.id, lines, balance: creditBalance(lines, todayIn(), rules.validityMonths), rules };
  }

  /**
   * Adds an earning under its key, cut to what the month's cap still allows. Returns false when the key was already
   * awarded (the unique index decides, so two runs at once award it once) or nothing is left under the cap.
   */
  private async earn(organizationId: string, userId: string, reason: string, key: string, amount: number, on: string, rules: CreditRules, note = '') {
    if (amount <= 0) return false;
    const existing = await this.ledger.findOne({ where: { organizationId, userId, key } });
    if (existing) return false;
    const lines = await this.ledger.find({ where: { organizationId, userId }, select: ['amount', 'reason', 'on'] });
    const allowed = underCap(lines, on.slice(0, 7), amount, rules.monthlyCap);
    if (!allowed) return false;
    try {
      await this.ledger.save(this.ledger.create({ organizationId, userId, reason, key, amount: allowed, on, note }));
      return true;
    } catch (error) {
      if (isUniqueViolation(error)) return false;
      throw error;
    }
  }

  /** The awards for one month (YYYY-MM) to every active member of the organisation. Safe to run again. */
  async award(organizationId: string, month: string) {
    // One read gives both the credit rules and the workspace's time zone, which
    // decides on which day a task was finished and so whether it was on time.
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    const rules = creditRulesFrom(organization?.settings);
    const { timeZone } = clockFrom(organization?.settings);
    const { from, to } = periodDays(month);
    const window = Between(new Date(`${from}T00:00:00Z`), new Date(`${to}T23:59:59Z`));
    const members = await this.users.find({ where: { organizationId, isActive: true }, select: ['id', 'createdAt'] });
    const profiles = await this.profiles.find({ where: { organizationId }, select: ['userId', 'hiredOn'] });
    const days = workingDays(month);
    let awarded = 0;
    for (const member of members) {
      const [finished, late, logged, ideas] = await Promise.all([
        this.tasks.find({ where: { organizationId, assigneeId: member.id, status: TaskStatus.DONE, completedAt: window }, select: ['dueDate', 'completedAt'] }),
        this.tasks.count({ where: { organizationId, assigneeId: member.id, status: Not(TaskStatus.DONE), dueDate: LessThanOrEqual(to) } }),
        this.logs.find({ where: { organizationId, userId: member.id, logDate: Between(from, to) }, select: ['logDate'] }),
        this.ideas.find({ where: { organizationId, authorId: member.id, status: IdeaStatus.DONE }, select: ['id', 'title'] }),
      ]);
      const dated = finished.filter((task) => task.dueDate);
      const onTime = dated.filter((task) => finishedOnTime(task, timeZone));
      if (onTimeMonth(dated.length, onTime.length, late) && (await this.earn(organizationId, member.id, 'on_time_month', `k1:${month}`, rules.onTimeMonth, to, rules))) awarded += 1;
      const loggedDays = new Set(logged.map((log) => String(log.logDate).slice(0, 10)));
      if (days.every((day) => loggedDays.has(day)) && (await this.earn(organizationId, member.id, 'logs_month', `logs:${month}`, rules.logsMonth, to, rules))) awarded += 1;
      for (const idea of ideas) {
        if (await this.earn(organizationId, member.id, 'idea', `idea:${idea.id}`, rules.idea, to, rules, idea.title)) awarded += 1;
      }
      const started = profiles.find((p) => p.userId === member.id)?.hiredOn ?? dayOf(member.createdAt)!;
      for (const year of yearsWorked(started, to)) {
        if (await this.earn(organizationId, member.id, 'years', `years:${year}`, rules.years, to, rules, `${year}`)) awarded += 1;
      }
    }
    return { month, awarded };
  }

  /** An administrator runs the award for a month by hand (the scheduler does the month before on the 1st). */
  async awardNow(month: unknown, user: CurrentUser) {
    const me = this.me(user);
    const value = typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : monthOf(new Date())!;
    return this.award(me.organizationId, value);
  }

  @Cron('0 20 9 1 * *', { name: 'credit-award', timeZone: organizationTimeZone() })
  async scheduledAward() {
    if (!this.config.get<boolean>('ENABLE_DAILY_REMINDERS', true)) return;
    const last = new Date();
    last.setUTCDate(0);
    const month = last.toISOString().slice(0, 7);
    const organizations = await this.organizations.find({ select: ['id'], where: { isActive: true } });
    for (const organization of organizations) {
      try {
        await this.award(organization.id, month);
      } catch (error) {
        this.logger.error(`credit award for ${organization.id} failed: ${(error as Error).message}`);
      }
    }
  }

  /** An administrator grants credits (a certificate, say), with a note. */
  async grant(userId: string, input: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    if (!me.isAdmin) throw apiError(ErrorCode.AccessDenied);
    // Credits buy things through requests, so nobody hands them to themself;
    // another administrator grants an administrator's.
    if (userId === me.id) throw apiError(ErrorCode.SelfReview);
    const amount = Math.round(Number(input.amount));
    if (!(amount > 0 && amount <= 10000)) throw apiError(ErrorCode.ValidationFailed, 'amount');
    const member = await this.users.findOne({ where: { id: userId, organizationId: me.organizationId }, select: ['id'] });
    if (!member) throw apiError(ErrorCode.ResourceNotFound, 'User');
    await this.ledger.save(
      this.ledger.create({
        organizationId: me.organizationId,
        userId: member.id,
        reason: 'grant',
        key: `grant:${Date.now()}`,
        amount,
        on: todayIn(),
        note: typeof input.note === 'string' ? input.note.trim().slice(0, 500) : '',
        createdBy: me.id,
      }),
    );
    return this.credits(member.id, user);
  }

  /** An administrator undoes a line by adding its opposite; a line is reversed at most once. */
  async reverse(entryId: string, user: CurrentUser) {
    const me = this.me(user);
    if (!me.isAdmin) throw apiError(ErrorCode.AccessDenied);
    const entry = await this.ledger.findOne({ where: { id: entryId, organizationId: me.organizationId } });
    if (!entry || entry.reason === 'reversal') throw apiError(ErrorCode.ResourceNotFound, 'Credit');
    try {
      await this.ledger.save(
        this.ledger.create({
          organizationId: me.organizationId,
          userId: entry.userId,
          reason: 'reversal',
          key: `reversal:${entry.id}`,
          amount: -entry.amount,
          on: todayIn(),
          reversesId: entry.id,
          createdBy: me.id,
        }),
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw apiError(ErrorCode.RequestState);
      throw error;
    }
    return this.credits(entry.userId, user);
  }

  /** Asks to spend credits on something (a course, a workshop); refused when the balance does not cover it. */
  async askToSpend(input: Record<string, unknown>, user: CurrentUser) {
    this.me(user); // refuses a caller without an organisation
    const amount = Math.round(Number(input.amount));
    const title = typeof input.title === 'string' ? input.title.trim().slice(0, 160) : '';
    if (!title) throw apiError(ErrorCode.ValidationFailed, 'title');
    if (!(amount > 0)) throw apiError(ErrorCode.ValidationFailed, 'amount');
    const { balance } = await this.credits(undefined, user);
    if (balance.available < amount) throw apiError(ErrorCode.NotEnoughCredits);
    await this.approvals.create('credit_spend', { title, amount, subject: `${title}: ${amount}`, reason: input.reason }, user);
    return this.credits(undefined, user);
  }

  /** The approved spending becomes a negative line - if the balance still covers it. Made as the approver. */
  async spend(userId: string, requestId: string, title: string, amount: number, approver: CurrentUser) {
    const me = this.me(approver);
    const [lines, rules] = await Promise.all([this.ledger.find({ where: { organizationId: me.organizationId, userId } }), this.rules(me.organizationId)]);
    if (creditBalance(lines, todayIn(), rules.validityMonths).available < amount) throw apiError(ErrorCode.NotEnoughCredits);
    await this.ledger.save(
      this.ledger.create({ organizationId: me.organizationId, userId, reason: 'spend', key: `spend:${requestId}`, amount: -amount, on: todayIn(), note: title, createdBy: me.id }),
    );
  }

  /** Everyone's balance, for whoever runs others' work. */
  async team(user: CurrentUser) {
    const me = this.me(user);
    if (!me.isManager) throw apiError(ErrorCode.AccessDenied);
    const [lines, rules] = await Promise.all([this.ledger.find({ where: { organizationId: me.organizationId } }), this.rules(me.organizationId)]);
    const today = todayIn();
    const byUser = new Map<string, typeof lines>();
    lines.forEach((line) => byUser.set(line.userId, [...(byUser.get(line.userId) ?? []), line]));
    return [...byUser.entries()].map(([userId, own]) => ({ userId, ...creditBalance(own, today, rules.validityMonths) }));
  }
}

