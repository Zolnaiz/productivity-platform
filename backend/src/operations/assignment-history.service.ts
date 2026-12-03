/**
 * Keeping and reading where people have worked (PLAN_V2 M1, M13). OrgService (a move on the map), PeopleService (a
 * team set on the profile) and CareerService (an approved promotion) call `record` with where the person was and
 * where they are now; UsersService writes the same lines for a title edited on the account. `forPerson` gives the
 * timeline (assignment-history.ts) to the person themself and to whoever manages people (people:update).
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { AssignmentReason, MAX_HISTORY, Placement, changesBetween, timeline } from './assignment-history';
import { AssignmentHistory } from './entities/assignment-history.entity';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

/** The rows for one person's changes, ready to save; shared with UsersService, which has no access to this service. */
export const historyRows = (
  organizationId: string,
  userId: string,
  before: Placement,
  after: Placement,
  changedBy: string,
  reason: AssignmentReason,
) => changesBetween(before, after).map((change) => ({ organizationId, userId, ...change, changedBy, reason }));

@Injectable()
export class AssignmentHistoryService {
  constructor(
    @InjectRepository(AssignmentHistory) private readonly lines: Repository<AssignmentHistory>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  /** Saves a line for each field that moved; nothing when nothing did. */
  async record(organizationId: string, userId: string, before: Placement, after: Placement, changedBy: string, reason: AssignmentReason) {
    const rows = historyRows(organizationId, userId, before, after, changedBy, reason);
    if (rows.length) await this.lines.save(rows.map((row) => this.lines.create(row)));
  }

  /** One person's positions, departments and teams over time: their own, or anybody's for people:update. */
  async forPerson(userId: string, user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    if (userId !== user.id && !hasPermission(user.role, 'people:update')) throw apiError(ErrorCode.AccessDenied);
    const member = await this.users.findOne({ where: { id: userId, organizationId: user.organizationId } });
    if (!member) throw apiError(ErrorCode.ResourceNotFound, 'User');
    const lines = await this.lines.find({
      where: { organizationId: user.organizationId, userId },
      order: { createdAt: 'DESC' },
      take: MAX_HISTORY,
    });
    return { userId, periods: timeline(lines), changes: lines.length };
  }
}
