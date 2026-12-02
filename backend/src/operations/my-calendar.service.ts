/**
 * The personal calendar (PLAN_V2 M3): loads what is the person's and dated - their tasks (and so their plan steps),
 * directives given to or by them, their development goals, their pins, their leave - and merges it with my-calendar.ts.
 * Only the caller's own; nobody reads another person's calendar here.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { DevelopmentGoal } from './entities/development.entity';
import { LeaveEntry } from './entities/leave.entity';
import { Directive } from './entities/people.entity';
import { PersonalNote } from './entities/personal-note.entity';
import { WorkTask } from './entities/task.entity';
import { myCalendar } from './my-calendar';

type CurrentUser = { id?: string; organizationId?: string };

const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

@Injectable()
export class MyCalendarService {
  constructor(
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(Directive) private readonly directives: Repository<Directive>,
    @InjectRepository(DevelopmentGoal) private readonly goals: Repository<DevelopmentGoal>,
    @InjectRepository(PersonalNote) private readonly notes: Repository<PersonalNote>,
    @InjectRepository(LeaveEntry) private readonly leave: Repository<LeaveEntry>,
  ) {}

  async mine(from: unknown, to: unknown, user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const today = new Date().toISOString().slice(0, 10);
    const start = isDay(from) ? from : today;
    const end = isDay(to) ? to : new Date(Date.now() + 31 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const organizationId = user.organizationId;
    const [tasks, toMe, byMe, goals, pins, leave] = await Promise.all([
      this.tasks.find({ where: { organizationId, assigneeId: user.id }, select: ['id', 'title', 'dueDate', 'status'] }),
      this.directives.find({ where: { organizationId, assigneeId: user.id }, select: ['id', 'title', 'dueDate', 'status'] }),
      this.directives.find({ where: { organizationId, createdBy: user.id }, select: ['id', 'title', 'dueDate', 'status'] }),
      this.goals.find({ where: { organizationId, userId: user.id }, select: ['id', 'skill', 'dueDate', 'status'] }),
      this.notes.find({ where: { organizationId, userId: user.id }, select: ['id', 'title', 'remindOn', 'taskId'] }),
      this.leave.find({ where: { organizationId, userId: user.id }, select: ['id', 'kind', 'startsOn', 'endsOn'] }),
    ]);
    const directives = [...new Map([...toMe, ...byMe].map((row) => [row.id, row])).values()];
    return { from: start, to: end, items: myCalendar({ tasks, directives, goals, pins, leave }, start, end, today) };
  }
}
