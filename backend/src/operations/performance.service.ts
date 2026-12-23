/**
 * Performance (PLAN_V2 M6): KPIs with their actuals - typed, or counted from the system's records with no typing -
 * the period's weighted score and suggested rating, the review from self to approved, and 360° feedback.
 *
 * Counted sources (the evidence is the records themselves):
 *   k1_on_time        the person's tasks finished in the period that had a due date: % finished on or before it (K1)
 *   tasks_done        how many of the person's tasks were finished in the period
 *   project_progress  % of the steps of the project in `sourceRef` that are done (M2)
 *   audit_score       the organisation's average 5S audit score in the period (K3)
 *
 * Who: a manager (people:update) sets and verifies KPIs and writes the manager step; HR (org:update) approves; the
 * person sees their own, writes the self step, reads the result and may comment or object. 360°: anybody in the
 * organisation may write once per person per period; the person reads colleagues' words without names, from three.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { AuditRun } from './entities/audit-run.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { Department } from './entities/department.entity';
import { Feedback360, Kpi, PerformanceReview } from './entities/performance.entity';
import { givenWork, TaskStatus, WorkTask } from './entities/task.entity';
import { NotificationsService } from './notifications.service';
import {
  achievement,
  cleanKpi,
  cleanRating,
  feedbackForPerson,
  isPeriod,
  nextStage,
  periodDays,
  periodScore,
  ratingFor,
  reviewStepRefusal,
  weightsComplete,
} from './performance';
import { clockFrom } from './organization-clock';
import { finishedOnTime } from './task-completion';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

const text = (value: unknown, max = 4000) => (typeof value === 'string' ? value.trim().slice(0, max) : undefined);

@Injectable()
export class PerformanceService {
  constructor(
    @InjectRepository(Kpi) private readonly kpis: Repository<Kpi>,
    @InjectRepository(PerformanceReview) private readonly reviews: Repository<PerformanceReview>,
    @InjectRepository(Feedback360) private readonly feedback: Repository<Feedback360>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(AuditRun) private readonly audits: Repository<AuditRun>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    private readonly notifications: NotificationsService,
    // Last, so callers that build the service by position keep their order.
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return {
      id: user.id,
      organizationId: user.organizationId,
      isManager: hasPermission(user.role, 'people:update'),
      isHr: hasPermission(user.role, 'org:update'),
    };
  }

  /** The person whose performance is asked for: oneself, or anybody for a manager. */
  private async person(userId: string | undefined, user: CurrentUser) {
    const me = this.me(user);
    const id = userId || me.id;
    if (id !== me.id && !me.isManager) throw apiError(ErrorCode.AccessDenied);
    const member = await this.users.findOne({ where: { id, organizationId: me.organizationId }, select: ['id', 'departmentId'] });
    if (!member) throw apiError(ErrorCode.ResourceNotFound, 'User');
    return { me, member };
  }

  /**
   * The actual of a counted KPI, from the records of its period. `timeZone` is
   * the workspace's, so a task finished near midnight lands on its own day.
   */
  private async counted(kpi: Kpi, timeZone: string): Promise<number | null> {
    const { from, to } = periodDays(kpi.period);
    const window = Between(new Date(`${from}T00:00:00Z`), new Date(`${to}T23:59:59Z`));
    switch (kpi.source) {
      case 'k1_on_time': {
        const done = await this.tasks.find({
          where: { organizationId: kpi.organizationId, assigneeId: kpi.userId, status: TaskStatus.DONE, completedAt: window },
          select: ['dueDate', 'completedAt'],
        });
        const dated = done.filter((task) => task.dueDate);
        if (!dated.length) return null;
        const onTime = dated.filter((task) => finishedOnTime(task, timeZone));
        return Math.round((onTime.length / dated.length) * 1000) / 10;
      }
      case 'tasks_done':
        return this.tasks.count({
          where: { organizationId: kpi.organizationId, assigneeId: kpi.userId, status: TaskStatus.DONE, completedAt: window, sourceType: givenWork() },
        });
      case 'project_progress': {
        if (!kpi.sourceRef) return null;
        const steps = await this.tasks.find({ where: { organizationId: kpi.organizationId, projectId: kpi.sourceRef }, select: ['status'] });
        return steps.length ? Math.round((steps.filter((s) => s.status === TaskStatus.DONE).length / steps.length) * 1000) / 10 : null;
      }
      case 'audit_score': {
        const runs = await this.audits.find({ where: { organizationId: kpi.organizationId, createdAt: window }, select: ['score'] });
        return runs.length ? Math.round((runs.reduce((sum, run) => sum + Number(run.score), 0) / runs.length) * 10) / 10 : null;
      }
      default:
        return kpi.actual ?? null;
    }
  }

  /** A person's KPIs for a period with actuals and achievements, the weighted score and the rating it suggests. */
  async scorecard(userId: string | undefined, period: string, user: CurrentUser) {
    if (!isPeriod(period)) throw apiError(ErrorCode.ValidationFailed, 'period');
    const { me, member } = await this.person(userId, user);
    const [rows, organization] = await Promise.all([
      this.kpis.find({ where: { organizationId: me.organizationId, userId: member.id, period }, order: { createdAt: 'ASC' } }),
      this.organizations.findOne({ where: { id: me.organizationId }, select: ['id', 'settings'] }),
    ]);
    const { timeZone } = clockFrom(organization?.settings);
    const kpis = await Promise.all(
      rows.map(async (kpi) => {
        const actual = await this.counted(kpi, timeZone);
        return { ...kpi, actual, achievement: achievement(kpi, actual) };
      }),
    );
    const score = periodScore(kpis);
    return { userId: member.id, period, kpis, score, suggestedRating: ratingFor(score), weightsComplete: weightsComplete(kpis) };
  }

  async addKpi(userId: string, input: Record<string, unknown>, user: CurrentUser) {
    const { me, member } = await this.person(userId, user);
    if (!me.isManager) throw apiError(ErrorCode.AccessDenied);
    const kpi = cleanKpi(input);
    if ('invalid' in kpi) throw apiError(ErrorCode.ValidationFailed, kpi.invalid);
    await this.kpis.save(this.kpis.create({ ...kpi, organizationId: me.organizationId, userId: member.id, createdBy: me.id }));
    return this.scorecard(member.id, kpi.period, user);
  }

  /**
   * Changes a KPI's actual (manual KPIs), ticks its milestones, or - for a manager - verifies it or removes it.
   * The person may record their own actual and milestones; verification is a manager's.
   */
  async updateKpi(id: string, change: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    const kpi = await this.kpis.findOne({ where: { id, organizationId: me.organizationId } });
    if (!kpi || (kpi.userId !== me.id && !me.isManager)) throw apiError(ErrorCode.ResourceNotFound, 'KPI');
    if (change.remove === true) {
      if (!me.isManager) throw apiError(ErrorCode.AccessDenied);
      await this.kpis.softRemove(kpi);
      return this.scorecard(kpi.userId, kpi.period, user);
    }
    if (change.actual !== undefined && kpi.source === 'manual') {
      const actual = change.actual === null || change.actual === '' ? null : Number(change.actual);
      if (actual !== null && !Number.isFinite(actual)) throw apiError(ErrorCode.ValidationFailed, 'actual');
      kpi.actual = actual;
      kpi.verifiedBy = null;
      kpi.verifiedAt = null;
    }
    if (Array.isArray(change.milestones)) {
      const ticks = change.milestones as unknown[];
      const milestones = kpi.milestones.map((milestone, index) => ({ ...milestone, done: ticks[index] === true }));
      // Like a new actual, different ticks are a different result from the one
      // the manager confirmed, so the confirmation no longer stands.
      if (milestones.some((milestone, index) => milestone.done !== Boolean(kpi.milestones[index].done))) {
        kpi.verifiedBy = null;
        kpi.verifiedAt = null;
      }
      kpi.milestones = milestones;
    }
    if (change.verified === true) {
      if (!me.isManager) throw apiError(ErrorCode.AccessDenied);
      // Said as what it is, as for every other decision on one's own work.
      if (kpi.userId === me.id) throw apiError(ErrorCode.SelfReview);
      kpi.verifiedBy = me.id;
      kpi.verifiedAt = new Date();
    }
    await this.kpis.save(kpi);
    return this.scorecard(kpi.userId, kpi.period, user);
  }

  private async reviewFor(userId: string, period: string, organizationId: string) {
    return (
      (await this.reviews.findOne({ where: { organizationId, userId, period } })) ??
      this.reviews.create({ organizationId, userId, period, stage: 'self', selfNote: '', managerNote: '', strengths: '', improvements: '', goals: '', hrNote: '', employeeComment: '', disputed: false })
    );
  }

  /** The review of a period with its KPI scorecard and the 360° feedback as this viewer may read it. */
  async review(userId: string | undefined, period: string, user: CurrentUser) {
    const { me, member } = await this.person(userId, user);
    const [review, card, feedback] = await Promise.all([
      this.reviewFor(member.id, period, me.organizationId),
      this.scorecard(member.id, period, user),
      this.feedback.find({ where: { organizationId: me.organizationId, aboutUserId: member.id, period }, order: { createdAt: 'ASC' } }),
    ]);
    // The person reads colleagues' words without names (from three); a manager or HR reads them as written.
    const shown = member.id === me.id ? feedbackForPerson(feedback) : { manager: feedback.filter((f) => f.relation === 'manager'), peers: feedback.filter((f) => f.relation === 'peer'), peersWaiting: 0 };
    return { review, scorecard: card, feedback: shown };
  }

  /**
   * Writes the step the review is at and, with `submit`, moves it on: self (the person) → manager → hr → approved.
   * Approving records the KPI score as it stands and tells the person.
   */
  async writeReview(userId: string, period: string, input: Record<string, unknown>, user: CurrentUser) {
    if (!isPeriod(period)) throw apiError(ErrorCode.ValidationFailed, 'period');
    const { me, member } = await this.person(userId, user);
    const review = await this.reviewFor(member.id, period, me.organizationId);
    const refusal = reviewStepRefusal(review, me);
    if (refusal === 'self_review') throw apiError(ErrorCode.SelfReview);
    if (refusal) throw apiError(ErrorCode.AccessDenied);

    if (review.stage === 'self') {
      if (input.rating !== undefined) review.selfRating = cleanRating(input.rating);
      review.selfNote = text(input.note) ?? review.selfNote;
    } else if (review.stage === 'manager') {
      if (input.rating !== undefined) review.managerRating = cleanRating(input.rating);
      review.managerNote = text(input.note) ?? review.managerNote;
      review.strengths = text(input.strengths) ?? review.strengths;
      review.improvements = text(input.improvements) ?? review.improvements;
      review.goals = text(input.goals) ?? review.goals;
      review.managerId = me.id;
    } else if (review.stage === 'hr') {
      review.hrNote = text(input.note) ?? review.hrNote;
      if (input.rating !== undefined) review.finalRating = cleanRating(input.rating);
    }

    if (input.submit === true) {
      if (review.stage === 'manager' && !review.managerRating) throw apiError(ErrorCode.ValidationFailed, 'rating');
      if (review.stage === 'hr') {
        review.finalRating = review.finalRating ?? review.managerRating ?? null;
        review.kpiScore = (await this.scorecard(member.id, period, user)).score;
        review.approvedBy = me.id;
        review.approvedAt = new Date();
      }
      review.stage = nextStage(review.stage);
    }
    const saved = await this.reviews.save(review);
    if (input.submit === true) await this.tellAboutStep(saved);
    return saved;
  }

  /** The person has read the approved review: their comment, and whether they object (HR is told). */
  async acknowledge(period: string, input: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    const review = await this.reviews.findOne({ where: { organizationId: me.organizationId, userId: me.id, period } });
    if (!review || review.stage !== 'approved') throw apiError(ErrorCode.RequestState);
    review.acknowledgedAt = new Date();
    review.employeeComment = text(input.comment) ?? '';
    review.disputed = input.disputed === true;
    const saved = await this.reviews.save(review);
    if (saved.disputed && saved.approvedBy) await this.tell(saved.approvedBy, saved, 'raised.reviewDisputed');
    return saved;
  }

  /** One 360° answer about somebody else; written again in the same period, it replaces the earlier one. */
  async giveFeedback(aboutUserId: string, period: string, input: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    if (!isPeriod(period)) throw apiError(ErrorCode.ValidationFailed, 'period');
    const about = await this.users.findOne({ where: { id: aboutUserId, organizationId: me.organizationId }, select: ['id', 'departmentId'] });
    if (!about) throw apiError(ErrorCode.ResourceNotFound, 'User');
    const strengths = text(input.strengths, 2000) ?? '';
    const improvements = text(input.improvements, 2000) ?? '';
    if (!strengths && !improvements) throw apiError(ErrorCode.ValidationFailed, 'strengths');
    const department = about.departmentId ? await this.departments.findOne({ where: { id: about.departmentId }, select: ['managerId'] }) : null;
    const relation = about.id === me.id ? 'self' : department?.managerId === me.id ? 'manager' : 'peer';
    const existing = await this.feedback.findOne({ where: { fromUserId: me.id, aboutUserId: about.id, period } });
    await this.feedback.save(Object.assign(existing ?? this.feedback.create({ organizationId: me.organizationId, fromUserId: me.id, aboutUserId: about.id, period }), { relation, strengths, improvements }));
    return { saved: true, relation };
  }

  /** Who should act next is told: the manager when the self step is sent, HR when the manager's is, the person at the end. */
  private async tellAboutStep(review: PerformanceReview) {
    if (review.stage === 'manager') {
      const member = await this.users.findOne({ where: { id: review.userId }, select: ['departmentId'] });
      const department = member?.departmentId ? await this.departments.findOne({ where: { id: member.departmentId }, select: ['managerId'] }) : null;
      if (department?.managerId && department.managerId !== review.userId) await this.tell(department.managerId, review, 'raised.reviewToRate');
    } else if (review.stage === 'approved') {
      await this.tell(review.userId, review, 'raised.reviewApproved');
    }
  }

  private async tell(userId: string, review: PerformanceReview, titleKey: string) {
    const titles: Record<string, string> = {
      'raised.reviewToRate': 'A performance review to rate: {{title}}',
      'raised.reviewApproved': 'Your performance review is ready: {{title}}',
      'raised.reviewDisputed': 'A performance review was objected to: {{title}}',
    };
    try {
      await this.notifications.notify({
        userId,
        organizationId: review.organizationId,
        title: titles[titleKey].replace('{{title}}', review.period),
        titleKey,
        titleParams: { title: review.period },
        body: '',
        link: '/performance',
        sourceType: 'performance_review',
        sourceId: `${review.id}:${titleKey}`,
      });
    } catch {
      // The review stands either way.
    }
  }
}
