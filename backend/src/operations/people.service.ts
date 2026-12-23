/**
 * People's cards and work profiles (PLAN_V2 M4, M12). Loads one organisation's active members with their profile,
 * department, team, open and finished work, ideas, audits and latest check-in, and asks people.ts and workload.ts
 * what each card says. What a card shows depends on who asks:
 *   everybody          name, position, department, team, badge number, level, skills, projects (and age if allowed)
 *   the person, and managers (workload:read)   workload against capacity and work pressure
 *   the person, and their department manager if they shared it   their own feeling
 *
 * Also the capacity of each person, which WorkloadService and the organisation map use.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, MoreThanOrEqual, Not, Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { User } from '../users/entities/user.entity';
import { AuditRun } from './entities/audit-run.entity';
import { Department } from './entities/department.entity';
import { Idea, IdeaStatus } from './entities/idea.entity';
import { OrgTeam, PersonProfile } from './entities/people.entity';
import { LeaveService } from './leave.service';
import { Project } from './entities/project.entity';
import { givenWork, TaskStatus, WorkTask } from './entities/task.entity';
import { WeeklyCheckin } from './entities/weekly-checkin.entity';
import { clockFrom } from './organization-clock';
import {
  cleanBirthYear,
  cleanCapacity,
  cleanSkills,
  experience,
  feelingVisible,
  topSkills,
  visibleAge,
  workPressure,
} from './people';
import { finishedOnTime, todayIn } from './task-completion';
import { cleanQLevel } from './jobs';
import { certificatesWithStatus, cleanCertificates, cleanCv, EMPTY_CV } from './credentials';
import { PersonWorkload, workloadByPerson } from './workload';
import { AssignmentHistoryService } from './assignment-history.service';
import { isCalendarDay } from '../shared/dates/calendar-day';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

export interface ProfileInput {
  employeeNumber?: unknown;
  weeklyCapacityHours?: unknown;
  skills?: unknown;
  teamId?: unknown;
  birthYear?: unknown;
  showAge?: unknown;
  qLevel?: unknown;
  hiredOn?: unknown;
  /** Set by a manager (people:update). */
  certificates?: unknown;
  /** Set by the person only. */
  cv?: unknown;
}

/** The fields only the person may set about themselves; a manager sets the rest. */
const OWN_FIELDS = new Set(['birthYear', 'showAge', 'cv']);

@Injectable()
export class PeopleService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    @InjectRepository(OrgTeam) private readonly teams: Repository<OrgTeam>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(Idea) private readonly ideas: Repository<Idea>,
    @InjectRepository(AuditRun) private readonly audits: Repository<AuditRun>,
    @InjectRepository(WeeklyCheckin) private readonly checkins: Repository<WeeklyCheckin>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    private readonly leave: LeaveService,
    private readonly history: AssignmentHistoryService,
  ) {}

  private me(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { id: user.id, organizationId: user.organizationId, role: user.role };
  }

  /** Each member's hours this workload week: their profile's weekly capacity, less their leave (LeaveService). */
  capacities(organizationId: string, today: string): Promise<(userId: string) => number> {
    return this.leave.capacities(organizationId, today);
  }

  /** The workload of everybody with open work, against their own capacity (workload.ts). */
  async loads(organizationId: string, today: string) {
    const [open, capacityOf] = await Promise.all([
      this.tasks.find({
        where: { organizationId, status: In([TaskStatus.TODO, TaskStatus.IN_PROGRESS, TaskStatus.REVIEW]) },
        select: ['id', 'assigneeId', 'status', 'dueDate', 'estimatedHours', 'actualHours', 'projectId'],
      }),
      this.capacities(organizationId, today),
    ]);
    return { open, capacityOf, loads: new Map(workloadByPerson(open, today, capacityOf).map((load) => [load.userId, load])) };
  }

  async organization(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    const { timeZone } = clockFrom(organization?.settings);
    return {
      // The workspace's own zone: "today" and whether work was finished on time are both its days.
      timeZone,
      today: todayIn(timeZone),
      showAge: organization?.settings?.people?.showAge === true,
    };
  }

  /** Every active member's card, as the viewer may see it. */
  async cards(user: CurrentUser) {
    const me = this.me(user);
    const { organizationId } = me;
    const { today, timeZone, showAge } = await this.organization(organizationId);
    const since = new Date(Date.parse(`${today}T00:00:00Z`) - 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const [members, profiles, departments, teams, finished, approved, ideas, audits, checkins, workload, projects] =
      await Promise.all([
        this.users.find({
          where: { organizationId, isActive: true },
          select: ['id', 'firstName', 'lastName', 'position', 'departmentId', 'profileImageUrl', 'role'],
        }),
        this.profiles.find({ where: { organizationId } }),
        this.departments.find({ where: { organizationId }, select: ['id', 'name', 'managerId'] }),
        this.teams.find({ where: { organizationId }, select: ['id', 'name', 'departmentId'] }),
        this.tasks.find({
          where: { organizationId, status: TaskStatus.DONE, assigneeId: Not(IsNull()), sourceType: givenWork() },
          select: ['assigneeId', 'dueDate', 'completedAt'],
        }),
        this.tasks.find({ where: { organizationId, reviewStatus: 'approved' }, select: ['assigneeId'] }),
        this.ideas.find({ where: { organizationId, status: In([IdeaStatus.APPROVED, IdeaStatus.DONE]) }, select: ['authorId'] }),
        this.audits.find({ where: { organizationId }, select: ['auditorId'] }),
        this.checkins.find({
          where: { organizationId, week: MoreThanOrEqual(since) },
          select: ['userId', 'week', 'feeling', 'shareFeeling'],
          order: { week: 'DESC' },
        }),
        this.loads(organizationId, today),
        this.projects.find({ where: { organizationId }, select: ['id', 'name', 'status'] }),
      ]);

    const seesWorkload = hasPermission(me.role, 'workload:read');
    const count = <T>(rows: T[], key: (row: T) => string | null | undefined) => {
      const counts = new Map<string, number>();
      rows.forEach((row) => {
        const id = key(row);
        if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
      });
      return counts;
    };
    const done = count(finished, (row) => row.assigneeId);
    const onTime = count(
      finished.filter((row) => finishedOnTime(row, timeZone)),
      (row) => row.assigneeId,
    );
    const approvedBy = count(approved, (row) => row.assigneeId);
    const ideasBy = count(ideas, (row) => row.authorId);
    const auditsBy = count(audits, (row) => row.auditorId);
    const openProjects = new Map(projects.filter((p) => p.status !== 'completed' && p.status !== 'cancelled').map((p) => [p.id, p.name]));
    const year = Number(today.slice(0, 4));

    return members.map((member) => {
      const profile = profiles.find((row) => row.userId === member.id);
      const department = departments.find((row) => row.id === member.departmentId);
      const team = teams.find((row) => row.id === profile?.teamId && row.departmentId === member.departmentId);
      const capacity = workload.capacityOf(member.id);
      const load: PersonWorkload | undefined = workload.loads.get(member.id);
      const self = member.id === me.id;
      const latest = checkins.find((row) => row.userId === member.id && row.feeling);
      const feelingShown =
        latest && feelingVisible(me.id, { userId: member.id, departmentManagerId: department?.managerId }, latest.shareFeeling);
      const projectNames = [
        ...new Set(workload.open.filter((task) => task.assigneeId === member.id && task.projectId && openProjects.has(task.projectId)).map((task) => task.projectId as string)),
      ].map((id) => ({ id, name: openProjects.get(id)! }));

      return {
        userId: member.id,
        name: `${member.firstName ?? ''} ${member.lastName ?? ''}`.trim(),
        position: member.position ?? null,
        role: member.role,
        photoUrl: member.profileImageUrl ?? null,
        employeeNumber: profile?.employeeNumber ?? null,
        // The person's level Q1-Q5 (M5): theirs, apart from their position's grade and from performance.
        qLevel: profile?.qLevel ?? null,
        department: department ? { id: department.id, name: department.name } : null,
        team: team ? { id: team.id, name: team.name } : null,
        isManager: !!department && department.managerId === member.id,
        ...experience({
          tasksDone: done.get(member.id) ?? 0,
          tasksOnTime: onTime.get(member.id) ?? 0,
          documentsApproved: approvedBy.get(member.id) ?? 0,
          ideasTakenUp: ideasBy.get(member.id) ?? 0,
          auditRuns: auditsBy.get(member.id) ?? 0,
        }),
        skills: topSkills(profile?.skills, 12),
        // Certificates are part of what everybody may know a colleague can do; whether each holds is worked out today.
        certificates: certificatesWithStatus(profile?.certificates, today),
        // The CV: the person and whoever assigns work.
        cv: self || seesWorkload ? profile?.cv ?? EMPTY_CV : null,
        projects: projectNames,
        age: visibleAge(profile?.birthYear, year, showAge, !!profile?.showAge),
        // Workload and pressure: the person and whoever assigns work; nobody else ranks colleagues.
        workload:
          self || seesWorkload
            ? {
                capacity,
                hours: load?.hours ?? 0,
                open: load?.open ?? 0,
                overdue: load?.overdue ?? 0,
                pressure: workPressure(load, capacity),
              }
            : null,
        feeling: feelingShown ? { value: latest!.feeling!, week: latest!.week, shared: latest!.shareFeeling } : null,
        // What the person themself may change on their own card.
        own: self ? { birthYear: profile?.birthYear ?? null, showAge: !!profile?.showAge } : undefined,
      };
    });
  }

  /**
   * Writes one skill to a person's profile because a request for it was approved (approvals.service.ts): the
   * approval is the permission, so this does not ask for people:update. An existing skill of the same name takes
   * the new level.
   */
  async grantSkill(userId: string, skill: { name: string; level: number }, approver: CurrentUser) {
    const me = this.me(approver);
    const profile =
      (await this.profiles.findOne({ where: { organizationId: me.organizationId, userId } })) ??
      this.profiles.create({ organizationId: me.organizationId, userId, skills: [], showAge: false });
    profile.skills = cleanSkills([
      ...(profile.skills ?? []).filter((row) => row.name.toLowerCase() !== skill.name.toLowerCase()),
      skill,
    ]);
    profile.updatedBy = me.id;
    await this.profiles.save(profile);
  }

  /**
   * Changes a profile. A manager (people:update) sets badge number, capacity, skills and team; the person sets
   * their own birth year and whether their age shows. Nobody else changes anything.
   */
  async updateProfile(userId: string, input: ProfileInput, user: CurrentUser) {
    const me = this.me(user);
    const member = await this.users.findOne({ where: { id: userId, organizationId: me.organizationId }, select: ['id', 'departmentId'] });
    if (!member) throw apiError(ErrorCode.ResourceNotFound, 'User');
    const fields = Object.keys(input ?? {}).filter((key) => (input as Record<string, unknown>)[key] !== undefined);
    const managing = hasPermission(me.role, 'people:update');
    const self = userId === me.id;
    if (fields.some((field) => (OWN_FIELDS.has(field) ? !self : !managing))) throw apiError(ErrorCode.AccessDenied);

    const profile =
      (await this.profiles.findOne({ where: { organizationId: me.organizationId, userId } })) ??
      this.profiles.create({ organizationId: me.organizationId, userId, skills: [], certificates: [], showAge: false });
    const { today } = await this.organization(me.organizationId);
    const teamBefore = profile.teamId ?? null;
    let teamName: string | null = null;

    if (input.employeeNumber !== undefined) {
      const number = typeof input.employeeNumber === 'string' ? input.employeeNumber.trim().slice(0, 40) : '';
      profile.employeeNumber = number || null;
    }
    if (input.weeklyCapacityHours !== undefined) profile.weeklyCapacityHours = cleanCapacity(input.weeklyCapacityHours);
    if (input.skills !== undefined) profile.skills = cleanSkills(input.skills);
    if (input.teamId !== undefined) {
      if (input.teamId === null || input.teamId === '') profile.teamId = null;
      else {
        // A team of the person's own department only; moving departments is the map's job.
        const team = await this.teams.findOne({ where: { id: String(input.teamId), organizationId: me.organizationId } });
        if (!team || team.departmentId !== member.departmentId) throw apiError(ErrorCode.ValidationFailed, 'teamId');
        profile.teamId = team.id;
        teamName = team.name;
      }
    }
    if (input.qLevel !== undefined) profile.qLevel = cleanQLevel(input.qLevel);
    if (input.certificates !== undefined) {
      const certificates = cleanCertificates(input.certificates);
      if (!certificates) throw apiError(ErrorCode.ValidationFailed, 'certificates');
      profile.certificates = certificates;
    }
    if (input.cv !== undefined) {
      const cv = cleanCv(input.cv);
      if (!cv) throw apiError(ErrorCode.ValidationFailed, 'cv');
      profile.cv = cv;
    }
    if (input.hiredOn !== undefined) {
      profile.hiredOn = isCalendarDay(input.hiredOn) ? input.hiredOn : null;
    }
    if (input.birthYear !== undefined) profile.birthYear = cleanBirthYear(input.birthYear, Number(today.slice(0, 4)));
    if (input.showAge !== undefined) profile.showAge = input.showAge === true;
    profile.updatedBy = me.id;
    await this.profiles.save(profile);
    if (input.teamId !== undefined && (profile.teamId ?? null) !== teamBefore) {
      const old = teamBefore ? await this.teams.findOne({ where: { id: teamBefore, organizationId: me.organizationId } }) : null;
      await this.history.record(
        me.organizationId,
        userId,
        { teamId: teamBefore, teamName: old?.name ?? null },
        { teamId: profile.teamId ?? null, teamName },
        me.id,
        'profile',
      );
    }
    return (await this.cards(user)).find((card) => card.userId === userId);
  }
}
