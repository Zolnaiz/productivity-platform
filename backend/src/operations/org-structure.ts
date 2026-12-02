/**
 * The organisation as a map (PLAN_V2 M13): branches (buildings) hold departments (floors/rooms), departments
 * hold standing teams, and teams hold people. Temporary project teams are not stored at all: a project's team is
 * whoever has unfinished work in it, so it forms when work is given out and disappears when the project is
 * completed or cancelled - nobody has to remember to disband it.
 *
 *   branch ─ department ─ team ─ person
 *                      └─ (no team) ─ person
 *   (no branch) ─ department …          (no department) ─ person
 *   project team = assignees of the project's open tasks, while the project is open
 *
 * Each building, floor and team carries a status from its people's workload (workload.ts), so the boss sees at a
 * glance where it is strained. Pure functions; OrgService loads the rows; org-structure.spec.ts states the rules.
 */
import { LoadLevel } from './workload';

export const MAX_ORG_NAME = 80;

export interface BranchRow {
  id: string;
  name: string;
  position?: number;
}
export interface DepartmentRow {
  id: string;
  name: string;
  branchId?: string | null;
  managerId?: string | null;
}
export interface TeamRow {
  id: string;
  name: string;
  departmentId?: string | null;
}
export interface PersonRow {
  userId: string;
  departmentId?: string | null;
  teamId?: string | null;
}
export interface ProjectRow {
  id: string;
  name: string;
  status: string;
  dueDate?: string | null;
}
export interface ProjectTaskRow {
  projectId?: string | null;
  assigneeId?: string | null;
  status: string;
}
/** What the map needs to know of each person's work: their load level and late tasks. */
export interface PersonSignal {
  level: LoadLevel;
  overdue: number;
}

export type PlaceStatus = 'calm' | 'busy' | 'strained';

export interface PlaceCounts {
  people: number;
  /** Over capacity this week. */
  over: number;
  busy: number;
  /** People with at least one late task. */
  late: number;
}

/**
 * calm: nobody over and nothing late; strained: a third or more of the people over capacity, or half or more
 * with late work; busy: anything in between. An empty place is calm.
 */
export const statusOf = (counts: PlaceCounts): PlaceStatus => {
  if (!counts.people) return 'calm';
  if (counts.over * 3 >= counts.people || counts.late * 2 >= counts.people) return 'strained';
  return counts.over || counts.late ? 'busy' : 'calm';
};

const countPeople = (userIds: string[], signals: Map<string, PersonSignal>): PlaceCounts =>
  userIds.reduce(
    (counts, userId) => {
      const signal = signals.get(userId);
      counts.people += 1;
      if (signal?.level === 'over') counts.over += 1;
      if (signal?.level === 'busy') counts.busy += 1;
      if ((signal?.overdue ?? 0) > 0) counts.late += 1;
      return counts;
    },
    { people: 0, over: 0, busy: 0, late: 0 },
  );

const place = (userIds: string[], signals: Map<string, PersonSignal>) => {
  const counts = countPeople(userIds, signals);
  return { counts, status: statusOf(counts) };
};

const OPEN_PROJECT = new Set(['planned', 'active', 'on_hold']);

/** Who is in each open project's team: the distinct assignees of its unfinished tasks, among `members`. */
export const projectTeams = (projects: ProjectRow[], tasks: ProjectTaskRow[], members: Set<string>) =>
  projects
    .filter((project) => OPEN_PROJECT.has(project.status))
    .map((project) => ({
      projectId: project.id,
      name: project.name,
      endsOn: project.dueDate ?? null,
      people: [
        ...new Set(
          tasks
            .filter((task) => task.projectId === project.id && task.status !== 'done' && task.assigneeId && members.has(task.assigneeId))
            .map((task) => task.assigneeId as string),
        ),
      ].sort(),
    }))
    .filter((team) => team.people.length > 0);

/**
 * The whole map. A person's team only counts when it belongs to their department (a stale team after a move
 * shows them under "no team" rather than in a room they left); a department whose branch is gone is unbranched.
 */
export const buildOrgTree = (input: {
  branches: BranchRow[];
  departments: DepartmentRow[];
  teams: TeamRow[];
  people: PersonRow[];
  projects: ProjectRow[];
  tasks: ProjectTaskRow[];
  signals: Map<string, PersonSignal>;
}) => {
  const { branches, departments, teams, people, signals } = input;
  const branchIds = new Set(branches.map((branch) => branch.id));
  const departmentIds = new Set(departments.map((department) => department.id));

  const department = (row: DepartmentRow) => {
    const members = people.filter((person) => person.departmentId === row.id);
    const ownTeams = teams.filter((team) => team.departmentId === row.id);
    const teamIds = new Set(ownTeams.map((team) => team.id));
    const ids = members.map((person) => person.userId).sort();
    return {
      id: row.id,
      name: row.name,
      managerId: row.managerId ?? null,
      ...place(ids, signals),
      teams: ownTeams.map((team) => {
        const inTeam = members.filter((person) => person.teamId === team.id).map((person) => person.userId).sort();
        return { id: team.id, name: team.name, people: inTeam, ...place(inTeam, signals) };
      }),
      noTeam: members.filter((person) => !person.teamId || !teamIds.has(person.teamId)).map((person) => person.userId).sort(),
    };
  };

  const branchOf = (row: DepartmentRow) => (row.branchId && branchIds.has(row.branchId) ? row.branchId : null);
  const buildings = [...branches]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.name.localeCompare(b.name))
    .map((branch) => {
      const floors = departments.filter((row) => branchOf(row) === branch.id).map(department);
      const ids = floors.flatMap((floor) => people.filter((p) => p.departmentId === floor.id).map((p) => p.userId));
      return { id: branch.id, name: branch.name, ...place(ids, signals), departments: floors };
    });

  const noDepartment = people
    .filter((person) => !person.departmentId || !departmentIds.has(person.departmentId))
    .map((person) => person.userId)
    .sort();
  const everybody = people.map((person) => person.userId);

  return {
    branches: buildings,
    unbranched: departments.filter((row) => !branchOf(row)).map(department),
    noDepartment,
    projectTeams: projectTeams(input.projects, input.tasks, new Set(everybody)).map((team) => ({
      ...team,
      ...place(team.people, signals),
    })),
    ...place(everybody, signals),
  };
};

/** A branch or team name: trimmed, 1-80 characters. */
export const cleanName = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name && name.length <= MAX_ORG_NAME ? name : null;
};
