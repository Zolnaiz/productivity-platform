/**
 * Workload (M12): loads one organisation's open tasks and active people, and asks workload.ts how loaded each
 * person is and what one more task would do, against each person's own weekly capacity (person_profiles); which
 * unstarted work could move from the overloaded to the free; and the organisation's rule for giving out work
 * (warn, or refuse past a limit), which OperationsService asks before a task is given to somebody.
 * "Today" is the organisation's calendar day.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { PersonProfile } from './entities/people.entity';
import { TaskStatus, WorkTask } from './entities/task.entity';
import { clockFrom } from './organization-clock';
import { setOrganizationSetting } from './organization-settings';
import { LeaveService } from './leave.service';
import { todayIn } from './task-completion';
import {
  AssignmentPolicy,
  AssignmentPreview,
  cleanWhatIf,
  limitRefusal,
  PersonWorkload,
  policyFrom,
  previewAssignment,
  simulateWorkload,
  suggestMoves,
  workloadByPerson,
} from './workload';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

export interface PreviewQuery {
  /** People to compare; every active member of the organisation when empty. */
  assigneeIds?: string[];
  dueDate?: string;
  estimatedHours?: number;
  /** The task being reassigned, left out of its current owner's load so it is not counted twice. */
  taskId?: string;
}

@Injectable()
export class WorkloadService {
  constructor(
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    private readonly leave: LeaveService,
  ) {}

  /**
   * Each person's hours this workload week: their profile's weekly capacity (the full-time week when none is set),
   * less the days they are on leave (LeaveService, leave.ts).
   */
  private async capacities(organizationId: string) {
    return this.leave.capacities(organizationId, await this.today(organizationId));
  }

  private organizationOf(user: CurrentUser) {
    if (!user?.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return user.organizationId;
  }

  private async today(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return todayIn(clockFrom(organization?.settings).timeZone);
  }

  /** Only the committed statuses: the backlog and finished work never weigh on anybody. */
  private openTasks(organizationId: string) {
    return this.tasks.find({
      where: { organizationId, status: In([TaskStatus.TODO, TaskStatus.IN_PROGRESS, TaskStatus.REVIEW]) },
      select: ['id', 'assigneeId', 'status', 'dueDate', 'estimatedHours', 'actualHours'],
    });
  }

  async team(user: CurrentUser): Promise<{ today: string; people: PersonWorkload[]; policy: AssignmentPolicy }> {
    const organizationId = this.organizationOf(user);
    const [today, tasks, capacityOf, policy] = await Promise.all([
      this.today(organizationId),
      this.openTasks(organizationId),
      this.capacities(organizationId),
      this.policy(organizationId),
    ]);
    return { today, people: workloadByPerson(tasks, today, capacityOf), policy };
  }

  /** Unstarted work that could move from somebody over capacity to somebody with room (workload.ts suggestMoves). */
  async suggestions(user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const [today, tasks, members, capacityOf] = await Promise.all([
      this.today(organizationId),
      this.openTasks(organizationId),
      this.users.find({ where: { organizationId, isActive: true }, select: ['id'] }),
      this.capacities(organizationId),
    ]);
    const moves = suggestMoves(tasks, members.map((member) => member.id), today, capacityOf);
    const titles = moves.length
      ? await this.tasks.find({ where: { id: In(moves.map((move) => move.taskId)) }, select: ['id', 'title', 'dueDate'] })
      : [];
    return {
      today,
      moves: moves.map((move) => {
        const task = titles.find((row) => row.id === move.taskId);
        return { ...move, title: task?.title ?? '', dueDate: task?.dueDate ?? null };
      }),
    };
  }

  /**
   * The week as it is beside the week with some work moved or some capacity changed (workload.ts simulateWorkload).
   * Only the organisation's own open tasks and active people can be named; nothing is saved.
   */
  async whatIf(input: Record<string, unknown>, user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const [today, tasks, members, capacityOf] = await Promise.all([
      this.today(organizationId),
      this.openTasks(organizationId),
      this.users.find({ where: { organizationId, isActive: true }, select: ['id'] }),
      this.capacities(organizationId),
    ]);
    const memberIds = members.map((member) => member.id);
    const whatIf = cleanWhatIf(input, new Set(memberIds), new Set(tasks.map((task) => task.id)));
    if ('invalid' in whatIf) throw apiError(ErrorCode.ValidationFailed, whatIf.invalid);
    return simulateWorkload(tasks, memberIds, today, capacityOf, whatIf);
  }

  async policy(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    return policyFrom(organization?.settings);
  }

  /** Changes the organisation's rule (org:update). */
  async setPolicy(input: Record<string, unknown>, user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const policy = policyFrom({ workload: input });
    // Only this key, in one statement: other settings saved meanwhile stay (organization-settings.ts).
    await setOrganizationSetting(this.organizations, organizationId, 'workload', policy);
    return policy;
  }

  /**
   * Refuses giving `task` to `assigneeId` when the organisation's rule is "limit" and it would take them past it,
   * unless the person giving it may override (workload:override). Under "warn" it never refuses: the dialog has
   * already shown the warnings. Called by OperationsService for a new task and for one that changes hands.
   */
  async assertWithinLimit(
    assigneeId: string | null | undefined,
    task: { id?: string; dueDate?: string | null; estimatedHours?: number | null; status?: string },
    user: CurrentUser,
  ) {
    if (!assigneeId || !user?.organizationId || !user.id) return;
    const policy = await this.policy(user.organizationId);
    if (policy.mode !== 'limit') return;
    const { candidates } = await this.preview(
      { assigneeIds: [assigneeId], dueDate: task.dueDate ?? undefined, estimatedHours: task.estimatedHours ?? undefined, taskId: task.id },
      user,
    );
    const [preview] = candidates;
    if (preview && limitRefusal(preview, policy, hasPermission(user.role, 'workload:override'))) {
      throw apiError(ErrorCode.AssignmentOverLimit);
    }
  }

  async preview(query: PreviewQuery, user: CurrentUser): Promise<{ today: string; candidates: AssignmentPreview[] }> {
    const organizationId = this.organizationOf(user);
    const [today, allTasks, members, capacityOf] = await Promise.all([
      this.today(organizationId),
      this.openTasks(organizationId),
      this.users.find({ where: { organizationId, isActive: true }, select: ['id'] }),
      this.capacities(organizationId),
    ]);
    // Only people of this organisation can be compared, whatever ids were asked for.
    const memberIds = new Set(members.map((member) => member.id));
    const candidates = query.assigneeIds?.length
      ? query.assigneeIds.filter((id) => memberIds.has(id))
      : [...memberIds];
    const tasks = query.taskId ? allTasks.filter((task) => task.id !== query.taskId) : allTasks;
    return {
      today,
      candidates: previewAssignment(
        tasks,
        candidates,
        { dueDate: query.dueDate, estimatedHours: query.estimatedHours, status: 'todo' },
        today,
        capacityOf,
      ),
    };
  }
}
