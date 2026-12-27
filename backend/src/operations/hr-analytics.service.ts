/**
 * HR analytics (PLAN_V2 M10): gathers the organisation's people figures from the services that own them, so every
 * number here is the same number its own page shows - levels and profiles, positions and grades (SkillsService),
 * training needs (SkillsService.gaps), people ready for promotion (CareerService), KPI scores (PerformanceService),
 * credits, the week's average feeling (CheckinsService) - and aggregates them with hr-analytics.ts. Only counts and
 * averages leave this service; small groups are hidden. For whoever runs others' work (workload:read).
 *
 * Who left and when: the product keeps no leaving date, so an account switched off counts as having left on the day
 * it was last changed. Close enough for a yearly retention rate; said here so nobody mistakes it for a record.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { User } from '../users/entities/user.entity';
import { CareerService } from './career.service';
import { CheckinsService, mondayOf } from './checkins.service';
import { Department } from './entities/department.entity';
import { CreditEntry } from './entities/development.entity';
import { PersonProfile } from './entities/people.entity';
import { Kpi } from './entities/performance.entity';
import { creditUse, gradeStructure, kpiByDepartment, levelDistribution, retention } from './hr-analytics';
import { toCsv } from '../shared/csv/csv';
import { isPeriod } from './performance';
import { PerformanceService } from './performance.service';
import { SkillsService } from './skills.service';
import { dayOf, todayIn } from './task-completion';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

@Injectable()
export class HrAnalyticsService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    @InjectRepository(Kpi) private readonly kpis: Repository<Kpi>,
    @InjectRepository(CreditEntry) private readonly ledger: Repository<CreditEntry>,
    private readonly skills: SkillsService,
    private readonly career: CareerService,
    private readonly performance: PerformanceService,
    private readonly checkins: CheckinsService,
  ) {}

  async overview(period: string, user: CurrentUser) {
    if (!user?.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    if (!isPeriod(period)) throw apiError(ErrorCode.ValidationFailed, 'period');
    const organizationId = user.organizationId;
    const year = period.slice(0, 4);

    const [members, profiles, departments, positions, gaps, scoredIds, credits, feeling] = await Promise.all([
      this.users.find({ where: { organizationId }, select: ['id', 'departmentId', 'isActive', 'createdAt', 'updatedAt'] }),
      this.profiles.find({ where: { organizationId }, select: ['userId', 'qLevel', 'targetPosition', 'hiredOn'] }),
      this.departments.find({ where: { organizationId }, select: ['id', 'name'] }),
      this.skills.listPositions(user),
      this.skills.gaps(user),
      this.kpis.createQueryBuilder('k').select('DISTINCT k.user_id', 'userId').where('k.organization_id = :organizationId AND k.period = :period AND k."deletedAt" IS NULL', { organizationId, period }).getRawMany<{ userId: string }>(),
      this.ledger.find({ where: { organizationId }, select: ['userId', 'amount', 'reason'] }),
      this.checkins.averageFeeling(mondayOf(todayIn()), user),
    ]);
    const active = members.filter((member) => member.isActive);
    const profileOf = new Map(profiles.map((profile) => [profile.userId, profile]));

    const scores = await Promise.all(
      scoredIds.map(async ({ userId }) => {
        const card = await this.performance.scorecard(userId, period, user);
        const departmentId = members.find((member) => member.id === userId)?.departmentId ?? null;
        return { departmentId, departmentName: departments.find((d) => d.id === departmentId)?.name ?? '-', score: card.score };
      }),
    );

    const withTarget = active.filter((member) => profileOf.get(member.id)?.targetPosition);
    const ready = (await Promise.all(withTarget.map((member) => this.career.career(member.id, user).then((c) => c.ready || !!c.waitingRequest)))).filter(Boolean).length;

    return {
      period,
      people: active.length,
      levels: levelDistribution(active.map((member) => profileOf.get(member.id)?.qLevel)),
      grades: gradeStructure(positions as Array<{ gradeBand: string | null; gradeStatus: string }>),
      kpiByDepartment: kpiByDepartment(scores),
      trainingNeeds: gaps.needs.slice(0, 10).map((need) => ({ name: need.name, people: need.people.length })),
      promotion: { aiming: withTarget.length, ready },
      credits: creditUse(credits),
      retention: retention(
        members.map((member) => ({
          joinedOn: profileOf.get(member.id)?.hiredOn ?? dayOf(member.createdAt)!,
          active: member.isActive,
          leftOn: member.isActive ? null : dayOf(member.updatedAt)!,
        })),
        `${year}-01-01`,
        `${year}-12-31`,
      ),
      feeling: feeling.average,
    };
  }

  /** The same figures as a CSV file, one section per figure. */
  async csv(period: string, user: CurrentUser) {
    const o = await this.overview(period, user);
    const rows: Array<Array<string | number | null>> = [
      ...Object.entries(o.levels).map(([key, value]) => ['level', key, value]),
      ...Object.entries(o.grades).map(([key, value]) => ['grade', key, value]),
      ...o.kpiByDepartment.map((row) => ['kpi_by_department', row.name, row.average]),
      ...o.trainingNeeds.map((row) => ['training_need', row.name, row.people]),
      ['promotion', 'aiming', o.promotion.aiming],
      ['promotion', 'ready', o.promotion.ready],
      ['credits', 'earned', o.credits.earned],
      ['credits', 'spent', o.credits.spent],
      ['retention', 'rate', o.retention.rate],
      ['retention', 'joined', o.retention.joined],
      ['feeling', 'average', o.feeling],
    ];
    return toCsv(['figure', 'item', 'value'], rows);
  }
}
