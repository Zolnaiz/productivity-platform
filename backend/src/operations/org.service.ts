/**
 * The organisation map (PLAN_V2 M13): branches, the departments in each, standing teams, who sits where, and the
 * temporary project teams worked out from open work. Reading it is for everybody (people:read); changing its
 * shape is for administrators (org:update). Every removal loosens rather than deletes: a branch removed leaves
 * its departments unbranched, a team removed leaves its people in their department with no team.
 *
 * The tree comes from org-structure.ts; the people on it are PeopleService cards, so a card looks the same on
 * the map, in the list and anywhere else.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { User } from '../users/entities/user.entity';
import { Department } from './entities/department.entity';
import { OrgBranch, OrgTeam, PersonProfile } from './entities/people.entity';
import { Project } from './entities/project.entity';
import { WorkTask } from './entities/task.entity';
import { buildOrgTree, cleanName, PersonSignal } from './org-structure';
import { setOrganizationSetting } from './organization-settings';
import { PeopleService } from './people.service';
import { AssignmentHistoryService } from './assignment-history.service';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

@Injectable()
export class OrgService {
  constructor(
    @InjectRepository(OrgBranch) private readonly branches: Repository<OrgBranch>,
    @InjectRepository(OrgTeam) private readonly teams: Repository<OrgTeam>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(PersonProfile) private readonly profiles: Repository<PersonProfile>,
    @InjectRepository(Project) private readonly projects: Repository<Project>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    private readonly people: PeopleService,
    private readonly history: AssignmentHistoryService,
  ) {}

  private organizationOf(user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return user.organizationId;
  }

  /** The whole map with every card on it. */
  async map(user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const { today, showAge } = await this.people.organization(organizationId);
    const [branches, departments, teams, members, profiles, projects, tasks, cards, workload] = await Promise.all([
      this.branches.find({ where: { organizationId } }),
      this.departments.find({ where: { organizationId }, select: ['id', 'name', 'branchId', 'managerId'] }),
      this.teams.find({ where: { organizationId } }),
      this.users.find({ where: { organizationId, isActive: true }, select: ['id', 'departmentId'] }),
      this.profiles.find({ where: { organizationId }, select: ['userId', 'teamId'] }),
      this.projects.find({ where: { organizationId }, select: ['id', 'name', 'status', 'dueDate'] }),
      this.tasks.find({ where: { organizationId }, select: ['projectId', 'assigneeId', 'status'] }),
      this.people.cards(user),
      this.people.loads(organizationId, today),
    ]);
    // Everybody's load drives the colours, even where the viewer may not see a single person's numbers: a
    // building's colour is a count, not a ranking.
    const signals = new Map<string, PersonSignal>(
      members.map((member) => {
        const load = workload.loads.get(member.id);
        return [member.id, { level: load?.level ?? 'free', overdue: load?.overdue ?? 0 }];
      }),
    );
    const teamOf = new Map(profiles.map((profile) => [profile.userId, profile.teamId]));
    return {
      today,
      showAge,
      tree: buildOrgTree({
        branches,
        departments,
        teams,
        people: members.map((member) => ({ userId: member.id, departmentId: member.departmentId, teamId: teamOf.get(member.id) })),
        projects,
        tasks,
        signals,
      }),
      cards,
    };
  }

  private async own<T extends { organizationId: string }>(repo: Repository<T>, id: string, organizationId: string, what: string) {
    const row = await repo.findOne({ where: { id, organizationId } as never });
    if (!row) throw apiError(ErrorCode.ResourceNotFound, what);
    return row;
  }

  private name(value: unknown) {
    const name = cleanName(value);
    if (!name) throw apiError(ErrorCode.ValidationFailed, 'name');
    return name;
  }

  async addBranch(input: { name?: unknown }, user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const count = await this.branches.count({ where: { organizationId } });
    await this.branches.save(this.branches.create({ organizationId, name: this.name(input?.name), position: count }));
    return this.map(user);
  }

  async renameBranch(id: string, input: { name?: unknown }, user: CurrentUser) {
    const branch = await this.own(this.branches, id, this.organizationOf(user), 'Branch');
    branch.name = this.name(input?.name);
    await this.branches.save(branch);
    return this.map(user);
  }

  /** Its departments stay, without a branch. */
  async removeBranch(id: string, user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const branch = await this.own(this.branches, id, organizationId, 'Branch');
    await this.departments.update({ organizationId, branchId: branch.id }, { branchId: null });
    await this.branches.softRemove(branch);
    return this.map(user);
  }

  /** Puts a department into a branch (or none). */
  async placeDepartment(departmentId: string, input: { branchId?: string | null }, user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const department = await this.departments.findOne({ where: { id: departmentId, organizationId } });
    if (!department) throw apiError(ErrorCode.ResourceNotFound, 'Department');
    if (input?.branchId) await this.own(this.branches, input.branchId, organizationId, 'Branch');
    department.branchId = input?.branchId || null;
    await this.departments.save(department);
    return this.map(user);
  }

  async addTeam(input: { departmentId?: string; name?: unknown }, user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const department = input?.departmentId
      ? await this.departments.findOne({ where: { id: input.departmentId, organizationId } })
      : null;
    if (!department) throw apiError(ErrorCode.ValidationFailed, 'departmentId');
    await this.teams.save(this.teams.create({ organizationId, departmentId: department.id, name: this.name(input?.name) }));
    return this.map(user);
  }

  async renameTeam(id: string, input: { name?: unknown }, user: CurrentUser) {
    const team = await this.own(this.teams, id, this.organizationOf(user), 'Team');
    team.name = this.name(input?.name);
    await this.teams.save(team);
    return this.map(user);
  }

  /** Its people stay in the department, with no team. */
  async removeTeam(id: string, user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const team = await this.own(this.teams, id, organizationId, 'Team');
    await this.profiles.update({ organizationId, teamId: team.id }, { teamId: null, updatedBy: user.id });
    await this.teams.softRemove(team);
    return this.map(user);
  }

  /**
   * Moves a person: into a team (which also puts them in that team's department), or into a department with no
   * team. Their account's department is the one the rest of the product already reads.
   */
  async movePerson(userId: string, input: { departmentId?: string | null; teamId?: string | null }, user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const member = await this.users.findOne({ where: { id: userId, organizationId } });
    if (!member) throw apiError(ErrorCode.ResourceNotFound, 'User');

    let departmentId = input?.departmentId ?? null;
    let teamId: string | null = null;
    let teamName: string | null = null;
    if (input?.teamId) {
      const team = await this.own(this.teams, input.teamId, organizationId, 'Team');
      departmentId = team.departmentId;
      teamId = team.id;
      teamName = team.name;
    } else if (departmentId && !(await this.departments.findOne({ where: { id: departmentId, organizationId } }))) {
      throw apiError(ErrorCode.ValidationFailed, 'departmentId');
    }
    // Where they were, with the names of the day, for the assignment history.
    const before = await this.placementOf(organizationId, member.departmentId ?? null, userId);

    // null clears the column; the entity types it as optional, not nullable.
    await this.users.update({ id: member.id }, { departmentId: departmentId as unknown as string });
    const profile =
      (await this.profiles.findOne({ where: { organizationId, userId } })) ??
      this.profiles.create({ organizationId, userId, skills: [], showAge: false });
    profile.teamId = teamId;
    profile.updatedBy = user.id;
    await this.profiles.save(profile);
    const department = departmentId ? await this.departments.findOne({ where: { id: departmentId, organizationId } }) : null;
    await this.history.record(
      organizationId,
      userId,
      before,
      { departmentId, departmentName: department?.name ?? null, teamId, teamName },
      user.id as string,
      'map',
    );
    return this.map(user);
  }

  /** A person's department and team as they are now, by id and by name. */
  private async placementOf(organizationId: string, departmentId: string | null, userId: string) {
    const profile = await this.profiles.findOne({ where: { organizationId, userId } });
    const [department, team] = await Promise.all([
      departmentId ? this.departments.findOne({ where: { id: departmentId, organizationId } }) : null,
      profile?.teamId ? this.teams.findOne({ where: { id: profile.teamId, organizationId } }) : null,
    ]);
    return { departmentId, departmentName: department?.name ?? null, teamId: profile?.teamId ?? null, teamName: team?.name ?? null };
  }

  /** Whether cards may show a person's age at all (each person still decides for themself). */
  async setShowAge(showAge: boolean, user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    // Only this key, in one statement: other settings saved meanwhile stay (organization-settings.ts).
    await setOrganizationSetting(this.organizations, organizationId, 'people', { ...(organization?.settings?.people ?? {}), showAge });
    return this.map(user);
  }
}
