/**
 * The personal calendar (PLAN_V2 M3): loads what is the person's and dated - their tasks (and so their plan steps),
 * the tasks they gave to others, directives given to or by them, their development goals, their goals for the day,
 * their pins, their leave - and merges it with my-calendar.ts.
 * Only the caller's own; nobody reads another person's calendar here.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, Not, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { DailyGoal } from './entities/daily-goal.entity';
import { DevelopmentGoal } from './entities/development.entity';
import { LeaveEntry } from './entities/leave.entity';
import { Directive } from './entities/people.entity';
import { PersonalNote } from './entities/personal-note.entity';
import { WorkTask } from './entities/task.entity';
import { myCalendar } from './my-calendar';
import { isCalendarDay } from '../shared/dates/calendar-day';
import { todayIn } from './task-completion';
import { addDays } from './leave';

type CurrentUser = { id?: string; organizationId?: string };

/** A real calendar day, YYYY-MM-DD (shared/dates/calendar-day.ts). */
const isDay = isCalendarDay;

@Injectable()
export class MyCalendarService {
  constructor(
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(Directive) private readonly directives: Repository<Directive>,
    @InjectRepository(DevelopmentGoal) private readonly goals: Repository<DevelopmentGoal>,
    @InjectRepository(PersonalNote) private readonly notes: Repository<PersonalNote>,
    @InjectRepository(LeaveEntry) private readonly leave: Repository<LeaveEntry>,
    @InjectRepository(DailyGoal) private readonly dailyGoals: Repository<DailyGoal>,
  ) {}

  async mine(from: unknown, to: unknown, user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const today = todayIn();
    const start = isDay(from) ? from : today;
    // A month on from the organization's today, not from today in UTC (a day behind until 08:00 in Ulaanbaatar).
    const end = isDay(to) ? to : addDays(start, 31);
    const organizationId = user.organizationId;
    const [tasks, assigned, toMe, byMe, goals, dailyGoals, pins, leave] = await Promise.all([
      this.tasks.find({ where: { organizationId, assigneeId: user.id }, select: ['id', 'title', 'titleKey', 'titleParams', 'dueDate', 'status'] }),
      // Work I added for somebody else; my own is already above, work with nobody on it is not anybody's day yet.
      this.tasks.find({
        where: { organizationId, reporterId: user.id, assigneeId: Not(user.id), dueDate: Between(start, end) },
        select: ['id', 'title', 'titleKey', 'titleParams', 'dueDate', 'status', 'assigneeId'],
      }),
      this.directives.find({ where: { organizationId, assigneeId: user.id }, select: ['id', 'title', 'dueDate', 'status'] }),
      this.directives.find({ where: { organizationId, createdBy: user.id }, select: ['id', 'title', 'dueDate', 'status'] }),
      this.goals.find({ where: { organizationId, userId: user.id }, select: ['id', 'skill', 'dueDate', 'status'] }),
      // A goal a day adds up; only the period's are read.
      this.dailyGoals.find({ where: { organizationId, userId: user.id, date: Between(start, end) }, select: ['id', 'title', 'date', 'completed'] }),
      this.notes.find({ where: { organizationId, userId: user.id }, select: ['id', 'title', 'remindOn', 'taskId'] }),
      this.leave.find({ where: { organizationId, userId: user.id }, select: ['id', 'kind', 'startsOn', 'endsOn'] }),
    ]);
    const directives = [...new Map([...toMe, ...byMe].map((row) => [row.id, row])).values()];
    return {
      from: start,
      to: end,
      items: myCalendar({ tasks, assigned, directives, goals, dailyGoals, pins, leave }, start, end, today),
    };
  }
}
