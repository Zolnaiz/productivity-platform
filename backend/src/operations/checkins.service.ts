/**
 * Weekly check-ins: one per person per week, keyed by the week's Monday (mondayOf). Feeds K6 in the reports, and
 * carries the person's own feeling (PLAN_V2 M12) with who may see it.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { isCalendarDay } from '../shared/dates/calendar-day';
import { User } from '../users/entities/user.entity';
import { SaveCheckinDto } from './dto/checkins.dto';
import { Department } from './entities/department.entity';
import { WeeklyCheckin } from './entities/weekly-checkin.entity';
import { expectedCheckinWriters } from './monthly-report';
import { NotificationsService } from './notifications.service';
import { cleanFeeling, feelingVisible, groupAverage } from './people';
import { organizationTimeZone, todayIn } from './task-completion';

type CurrentUser = { id?: string; organizationId?: string };

/**
 * The Monday of the week a date falls in, as a calendar day.
 *
 * The day comes straight from a query string (check-ins, gemba walks), so
 * anything that is not a real day is the caller's mistake: it used to reach
 * toISOString as an invalid date and come back as a server error.
 */
export const mondayOf = (day: string) => {
  if (!isCalendarDay(day)) throw apiError(ErrorCode.ValidationFailed, 'week');
  const [year, month, date] = day.split('-').map(Number);
  const at = new Date(Date.UTC(year, month - 1, date));
  // getUTCDay: Sunday 0 ... Saturday 6. Monday starts the week, as it does in Mongolia.
  const back = (at.getUTCDay() + 6) % 7;
  at.setUTCDate(at.getUTCDate() - back);
  return at.toISOString().slice(0, 10);
};

/**
 * Weekly check-ins: each person's own, and - for somebody who runs the work -
 * the whole team's for a week, problems included.
 */
@Injectable()
export class CheckinsService {
  constructor(
    @InjectRepository(WeeklyCheckin) private readonly checkins: Repository<WeeklyCheckin>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    private readonly notifications: NotificationsService,
  ) {}

  private who(user: CurrentUser) {
    if (!user?.organizationId || !user.id) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { organizationId: user.organizationId, userId: user.id };
  }

  async findMine(week: string, user: CurrentUser) {
    const { userId } = this.who(user);
    return (await this.checkins.findOne({ where: { userId, week: mondayOf(week) } })) ?? null;
  }

  /** Written again in the same week, it is the same check-in, updated. */
  async saveMine(payload: SaveCheckinDto, user: CurrentUser) {
    const { organizationId, userId } = this.who(user);
    const week = mondayOf(payload.week);
    const existing = await this.checkins.findOne({ where: { userId, week } });
    const checkin =
      existing ?? this.checkins.create({ organizationId, userId, week, progress: '', plans: '', problems: '' });

    if (payload.progress !== undefined) checkin.progress = payload.progress.trim();
    if (payload.plans !== undefined) checkin.plans = payload.plans.trim();
    if (payload.problems !== undefined) checkin.problems = payload.problems.trim();
    if (payload.feeling !== undefined) checkin.feeling = cleanFeeling(payload.feeling);
    if (payload.shareFeeling !== undefined) checkin.shareFeeling = payload.shareFeeling;

    return this.checkins.save(checkin);
  }

  /**
   * Everybody's for the week, in the organization of whoever asks. Each feeling is left out unless the viewer may
   * see it (people.ts feelingVisible: the person, or their department's manager when shared); the team's average
   * comes beside the list, from three answers up.
   */
  async findTeam(week: string, user: CurrentUser) {
    const { organizationId, userId: viewerId } = this.who(user);
    const rows = await this.checkins.find({ where: { organizationId, week: mondayOf(week) }, order: { updatedAt: 'DESC' } });
    const people = rows.length
      ? await this.users.find({ where: { id: In(rows.map((row) => row.userId)) }, select: ['id', 'departmentId'] })
      : [];
    const departments = await this.departments.find({ where: { organizationId }, select: ['id', 'managerId'] });
    const managerOf = (personId: string) => {
      const departmentId = people.find((person) => person.id === personId)?.departmentId;
      return departments.find((department) => department.id === departmentId)?.managerId ?? null;
    };
    return rows.map((row) =>
      feelingVisible(viewerId, { userId: row.userId, departmentManagerId: managerOf(row.userId) }, row.shareFeeling)
        ? row
        : { ...row, feeling: null },
    );
  }

  /**
   * Reminds everybody expected to write a check-in (K6's own rule, monthly-report.ts) who has not written the week's.
   * Pressed twice in a day it reaches nobody twice: the notice is known by its week and the day it was sent.
   */
  async remind(week: string, user: CurrentUser) {
    const { organizationId, userId } = this.who(user);
    const monday = mondayOf(week);
    const members = await this.users.find({ where: { organizationId } });
    const written = await this.checkins.find({ where: { organizationId, week: monday }, select: ['userId'] });
    const has = new Set(written.map((row) => row.userId));
    const missing = (expectedCheckinWriters(members, { id: userId, ownOnly: false }) ?? []).filter((id) => !has.has(id));
    const told = await Promise.all(
      missing.map((id) =>
        this.notifications.notify({
          userId: id,
          organizationId,
          title: `Write your weekly check-in: ${monday}`,
          titleKey: 'raised.checkinReminder',
          titleParams: { week: monday },
          link: '/weekly',
          sourceType: 'weekly_checkin',
          sourceId: `${monday}:${todayIn(organizationTimeZone())}`,
        }),
      ),
    );
    return { week: monday, reminded: told.filter(Boolean).length };
  }

  /** The week's average feeling across the organisation, or null below three answers (people.ts groupAverage). */
  async averageFeeling(week: string, user: CurrentUser) {
    const { organizationId } = this.who(user);
    const rows = await this.checkins.find({ where: { organizationId, week: mondayOf(week) }, select: ['feeling'] });
    return { week: mondayOf(week), average: groupAverage(rows.map((row) => row.feeling)) };
  }
}
