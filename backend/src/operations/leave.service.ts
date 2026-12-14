/**
 * Leave (PLAN_V2 M12; rules in leave.ts). Keeps who is away when, and turns it into capacity for everybody that
 * weighs workload (WorkloadService, PeopleService) and into "away" for the approval matrix (ApprovalsService).
 *
 *   the person                    records, reads and removes their own leave
 *   managers (people:update)      record and remove leave for anybody in the organisation
 *   whoever plans (workload:read) reads everybody's dates
 *   why (kind and note)           only the person, whoever recorded it, and administrators (org:update): sick leave
 *                                 is not a line manager's business, only that the person is away
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThanOrEqual, MoreThanOrEqual, Repository } from 'typeorm';
import { hasPermission } from '../shared/roles';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { User } from '../users/entities/user.entity';
import { LeaveEntry } from './entities/leave.entity';
import { PersonProfile } from './entities/people.entity';
import { addDays, capacityWithLeave, LeaveSpan, leaveRefusal, overlaps } from './leave';
import { capacityOrDefault } from './people';
import { HORIZON_DAYS } from './workload';
import { isCalendarDay } from '../shared/dates/calendar-day';
import { todayIn } from './task-completion';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

/** A real calendar day, YYYY-MM-DD (shared/dates/calendar-day.ts). */
const isDay = isCalendarDay;

@Injectable()
export class LeaveService {
  constructor(
    @InjectRepository(LeaveEntry) private readonly entries: Repository<LeaveEntry>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId, role: user.role };
  }

  /** Entries that share a day with `from`..`to`, for one organisation (and one person when given). */
  private overlapping(organizationId: string, from: string, to: string, userId?: string) {
    return this.entries.find({
      where: { organizationId, ...(userId ? { userId } : {}), startsOn: LessThanOrEqual(to), endsOn: MoreThanOrEqual(from) },
      order: { startsOn: 'ASC' },
    });
  }

  /** The entry as the caller may see it: why only for the person, whoever recorded it, and administrators. */
  private view(entry: LeaveEntry, me: { id: string; role?: string }) {
    const full = entry.userId === me.id || entry.createdBy === me.id || hasPermission(me.role, 'org:update');
    return {
      id: entry.id,
      userId: entry.userId,
      startsOn: String(entry.startsOn).slice(0, 10),
      endsOn: String(entry.endsOn).slice(0, 10),
      kind: full ? entry.kind : 'away',
      note: full ? entry.note : '',
      createdBy: entry.createdBy,
    };
  }

  /**
   * Leave between `from` and `to` (default: today and the next 60 days). Mine when no `userId` is given; one other
   * person's, or `all`, for whoever plans work.
   */
  async list(query: { userId?: string; from?: string; to?: string }, user: CurrentUser) {
    const me = this.me(user);
    const today = todayIn();
    const from = isDay(query.from) ? query.from : today;
    const to = isDay(query.to) ? query.to : addDays(from, 60);
    const userId = query.userId && query.userId !== me.id ? query.userId : me.id;
    if (userId !== me.id && !hasPermission(me.role, 'workload:read')) throw apiError(ErrorCode.AccessDenied);
    const rows = await this.overlapping(me.organizationId, from, to, userId === 'all' ? undefined : userId);
    return { from, to, entries: rows.map((row) => this.view(row, me)) };
  }

  async create(input: Record<string, unknown>, user: CurrentUser) {
    const me = this.me(user);
    const userId = typeof input.userId === 'string' && input.userId ? input.userId : me.id;
    if (userId !== me.id) {
      if (!hasPermission(me.role, 'people:update')) throw apiError(ErrorCode.AccessDenied);
      const person = await this.users.findOne({ where: { id: userId, organizationId: me.organizationId }, select: ['id'] });
      if (!person) throw apiError(ErrorCode.ResourceNotFound);
    }
    const refused = leaveRefusal(input);
    if (refused) throw apiError(ErrorCode.ValidationFailed, refused);
    const span = { startsOn: input.startsOn as string, endsOn: input.endsOn as string };
    const existing = await this.overlapping(me.organizationId, span.startsOn, span.endsOn, userId);
    if (existing.some((entry) => overlaps(entry, span))) throw apiError(ErrorCode.LeaveOverlap);
    const saved = await this.entries.save(
      this.entries.create({
        organizationId: me.organizationId,
        userId,
        ...span,
        kind: input.kind as string,
        note: typeof input.note === 'string' ? input.note.trim().slice(0, 200) : '',
        createdBy: me.id,
      }),
    );
    return this.view(saved, me);
  }

  /** Removes an entry: the person's own, or anybody's for a manager. Somebody else's is "not found" to the rest. */
  async remove(id: string, user: CurrentUser) {
    const me = this.me(user);
    const entry = await this.entries.findOne({ where: { id, organizationId: me.organizationId } });
    if (!entry || (entry.userId !== me.id && !hasPermission(me.role, 'people:update'))) throw apiError(ErrorCode.ResourceNotFound);
    await this.entries.softRemove(entry);
    return { id };
  }

  /**
   * Each member's hours for the workload week starting `today`: the profile's weekly capacity (people.ts, the
   * full-time week when unset), less the working days they are on leave (leave.ts capacityWithLeave).
   */
  async capacities(organizationId: string, today: string): Promise<(userId: string) => number> {
    const [profiles, leave] = await Promise.all([
      this.profiles.find({ where: { organizationId }, select: ['userId', 'weeklyCapacityHours'] }),
      this.overlapping(organizationId, today, addDays(today, HORIZON_DAYS - 1)),
    ]);
    const weekly = new Map(profiles.map((row) => [row.userId, row.weeklyCapacityHours]));
    const spans = new Map<string, LeaveSpan[]>();
    for (const entry of leave) spans.set(entry.userId, [...(spans.get(entry.userId) ?? []), entry]);
    return (userId) => capacityWithLeave(capacityOrDefault(weekly.get(userId)), spans.get(userId) ?? [], today);
  }

  /** Who is on leave on `day`: the approval matrix passes their decisions to a substitute. */
  async awayOn(organizationId: string, day: string): Promise<string[]> {
    const rows = await this.overlapping(organizationId, day, day);
    return [...new Set(rows.map((row) => row.userId))];
  }
}
