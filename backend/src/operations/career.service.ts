/**
 * Career (PLAN_V2 M7): the position a person aims for, its requirements met or not (career.ts), and the promotion
 * request when all are met - decided through the approval matrix (approvals.ts type promotion). Approved, the
 * person's position title becomes the target (users.position), their target is cleared, and the approval request
 * itself stays as the record of who decided and when.
 *
 * A person reads and changes their own career; a manager (people:update) reads anybody's.
 */
import { forwardRef, Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { ApprovalsService } from './approvals.service';
import { careerChecklist, readyToApply, yearsBetween } from './career';
import { ApprovalRequest } from './entities/approval-request.entity';
import { DevelopmentGoal } from './entities/development.entity';
import { PersonProfile } from './entities/people.entity';
import { PerformanceReview } from './entities/performance.entity';
import { PositionRequirement } from './entities/skill.entity';
import { positionKey } from './skills';
import { AssignmentHistoryService } from './assignment-history.service';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

@Injectable()
export class CareerService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(PositionRequirement) private readonly positions: Repository<PositionRequirement>,
    @InjectRepository(PerformanceReview) private readonly reviews: Repository<PerformanceReview>,
    @InjectRepository(ApprovalRequest) private readonly requests: Repository<ApprovalRequest>,
    @InjectRepository(DevelopmentGoal) private readonly goals: Repository<DevelopmentGoal>,
    // approvals.service.ts reaches back here to apply an approved promotion: resolved late.
    @Inject(forwardRef(() => ApprovalsService)) private readonly approvals: ApprovalsService,
    private readonly history: AssignmentHistoryService,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId, isManager: hasPermission(user.role, 'people:update') };
  }

  private profileOf(organizationId: string, userId: string) {
    return this.profiles.findOne({ where: { organizationId, userId } });
  }

  /** A person's current and target position, the checklist, whether they may apply, and a request already waiting. */
  async career(userId: string | undefined, user: CurrentUser) {
    const me = this.me(user);
    const id = userId || me.id;
    if (id !== me.id && !me.isManager) throw apiError(ErrorCode.AccessDenied);
    const member = await this.users.findOne({ where: { id, organizationId: me.organizationId }, select: ['id', 'position', 'createdAt'] });
    if (!member) throw apiError(ErrorCode.ResourceNotFound, 'User');
    const profile = await this.profileOf(me.organizationId, id);
    const target = profile?.targetPosition
      ? await this.positions.findOne({ where: { organizationId: me.organizationId, positionKey: positionKey(profile.targetPosition) } })
      : null;
    const [lastReview, waiting, goals] = await Promise.all([
      this.reviews.findOne({ where: { organizationId: me.organizationId, userId: id, stage: 'approved' }, order: { approvedAt: 'DESC' } }),
      this.requests.findOne({ where: { organizationId: me.organizationId, requesterId: id, type: 'promotion', status: 'submitted' } }),
      // Finished trainings: formal goals done and verified (career.ts trainingsDone picks them).
      this.goals.find({ where: { organizationId: me.organizationId, userId: id, kind: 'formal', status: 'done' } }),
    ]);
    const today = new Date().toISOString().slice(0, 10);
    const started = profile?.hiredOn ?? new Date(member.createdAt).toISOString().slice(0, 10);
    const items = target
      ? careerChecklist(target, {
          skills: profile?.skills ?? [],
          qLevel: profile?.qLevel ?? null,
          years: yearsBetween(started, today),
          lastRating: lastReview?.finalRating ?? null,
          certificates: profile?.certificates ?? [],
          today,
          goals,
        })
      : [];
    return {
      userId: id,
      position: member.position ?? null,
      target: profile?.targetPosition ?? null,
      items,
      ready: readyToApply(items) && !waiting,
      waitingRequest: waiting ? { id: waiting.id, approverId: waiting.approverId, submittedAt: waiting.submittedAt } : null,
    };
  }

  /** Chooses (or clears, with null) the position one aims for; it must be a position the organisation describes. */
  async setTarget(position: unknown, user: CurrentUser) {
    const me = this.me(user);
    let target: string | null = null;
    if (typeof position === 'string' && position.trim()) {
      const row = await this.positions.findOne({ where: { organizationId: me.organizationId, positionKey: positionKey(position) } });
      if (!row) throw apiError(ErrorCode.ValidationFailed, 'position');
      target = row.position;
    }
    const profile =
      (await this.profileOf(me.organizationId, me.id)) ??
      this.profiles.create({ organizationId: me.organizationId, userId: me.id, skills: [], showAge: false });
    profile.targetPosition = target;
    await this.profiles.save(profile);
    return this.career(undefined, user);
  }

  /** Sends the promotion request, only when every requirement is met and none is already waiting. */
  async apply(reason: unknown, user: CurrentUser) {
    const current = await this.career(undefined, user);
    if (!current.target || !current.ready) throw apiError(ErrorCode.RequestState);
    await this.approvals.create(
      'promotion',
      { position: current.target, subject: `${current.position ?? '-'} → ${current.target}`, reason },
      user,
    );
    return this.career(undefined, user);
  }

  /** The approved promotion: the person takes the position; their target is cleared. Made as the approver. */
  async promote(userId: string, position: string, approver: CurrentUser) {
    const me = this.me(approver);
    const member = await this.users.findOne({ where: { id: userId, organizationId: me.organizationId } });
    if (!member) throw apiError(ErrorCode.ResourceNotFound, 'User');
    await this.users.update({ id: member.id }, { position });
    await this.history.record(me.organizationId, userId, { position: member.position ?? null }, { position }, me.id, 'promotion');
    const profile = await this.profileOf(me.organizationId, userId);
    if (profile) {
      profile.targetPosition = null;
      profile.updatedBy = me.id;
      await this.profiles.save(profile);
    }
  }
}
