/**
 * API client for people's cards, the organisation map and directives (PLAN_V2 M4, M12, M13, M14):
 * /people/cards, /people/:id/profile, /org/*, /directives and /checkins/feeling (backend
 * operations/people.controller.ts). The server decides what each viewer may see and change.
 *
 * The demo workspace keeps a small organisation in this browser - two branches, four departments, two teams,
 * the demo members spread across them - and works the cards and colours out of the demo tasks with the web copy
 * of the workload rules, so the map can be shown without a server.
 */
import { WEEKLY_CAPACITY_HOURS, workloadByPerson } from '../components/workload/workload';
import { memberName } from '../types/people.types';
import { localDay } from '../utils/localDay';
import { api, isDemoMode, unwrapApiResponse } from './api';
import { operationsService } from './operations.service';
import { peopleService } from './people.service';

export type LoadLevel = 'free' | 'busy' | 'over';
export type PlaceStatus = 'calm' | 'busy' | 'strained';

export interface Pressure {
  /** 1 light … 5 too much (backend people.ts workPressure). */
  score: number;
  percent: number | null;
  level: LoadLevel;
  reasons: string[];
}

export interface PersonCard {
  userId: string;
  name: string;
  position: string | null;
  role: string;
  photoUrl: string | null;
  employeeNumber: string | null;
  /** Employee level Q1-Q5 (M5), apart from the position's grade. */
  qLevel?: number | null;
  department: { id: string; name: string } | null;
  team: { id: string; name: string } | null;
  isManager: boolean;
  xp: number;
  level: number;
  levelStartsAt: number;
  nextLevelAt: number;
  skills: Array<{ name: string; level: number }>;
  /** Certificates with whether each still holds (M4); absent in the demo workspace. */
  certificates?: CertificateRow[];
  /** The CV: for the person and their managers only, otherwise null. */
  cv?: Cv | null;
  projects: Array<{ id: string; name: string }>;
  age: number | null;
  /** Only for the person and for managers. */
  workload: { capacity: number; hours: number; open: number; overdue: number; pressure: Pressure } | null;
  /** Only for the person and, when shared, their manager. */
  feeling: { value: number; week: string; shared: boolean } | null;
  own?: { birthYear: number | null; showAge: boolean };
}

export interface Place {
  counts: { people: number; over: number; busy: number; late: number };
  status: PlaceStatus;
}
export interface TeamNode extends Place {
  id: string;
  name: string;
  people: string[];
}
export interface DepartmentNode extends Place {
  id: string;
  name: string;
  managerId: string | null;
  teams: TeamNode[];
  noTeam: string[];
}
export interface BranchNode extends Place {
  id: string;
  name: string;
  departments: DepartmentNode[];
}
export interface ProjectTeam extends Place {
  projectId: string;
  name: string;
  endsOn: string | null;
  people: string[];
}
export interface OrgTree extends Place {
  branches: BranchNode[];
  unbranched: DepartmentNode[];
  noDepartment: string[];
  projectTeams: ProjectTeam[];
}
/** One stretch of a position, department or team (backend operations/assignment-history.ts). */
export interface AssignmentPeriod {
  value: string | null;
  label: string | null;
  from: string | null;
  to: string | null;
  changedBy: string | null;
  reason: string | null;
}

export interface PersonHistory {
  userId: string;
  periods: Record<'position' | 'department' | 'team', AssignmentPeriod[]>;
  changes: number;
}

export interface OrgMap {
  today: string;
  showAge: boolean;
  tree: OrgTree;
  cards: PersonCard[];
}

export interface Directive {
  id: string;
  title: string;
  description: string;
  dueDate: string | null;
  createdBy: string;
  assigneeId: string;
  status: 'sent' | 'accepted' | 'done';
  acceptedAt?: string | null;
  doneAt?: string | null;
  projectIds: string[];
  progress: { projects: number; total: number; done: number; percent: number };
  late: boolean;
  projects: Array<{ id: string; name: string; status: string }>;
  /** The KPIs it is measured by (M14), where each stands now; absent in the demo workspace. */
  indicators?: DirectiveIndicator[];
  createdAt?: string;
}

export interface DirectiveIndicator {
  id: string;
  name: string;
  unit: string;
  targetValue?: number | null;
  targetPeriod?: string | null;
  latest: { period: string; value: number | null } | null;
  /** The framework's status (achieved, on_track, at_risk, off_track, no_target, no_data), or gone. */
  status: string;
}

export interface Certificate {
  name: string;
  issuer: string;
  issuedOn: string | null;
  expiresOn: string | null;
}
export interface CertificateRow extends Certificate {
  status: 'valid' | 'expiring' | 'expired' | 'permanent';
}
export interface Cv {
  summary: string;
  education: Array<{ school: string; degree: string; year: number | null }>;
  experience: Array<{ employer: string; role: string; from: string | null; to: string | null }>;
}

export interface ProfileChange {
  employeeNumber?: string | null;
  weeklyCapacityHours?: number | null;
  skills?: Array<{ name: string; level: number }>;
  teamId?: string | null;
  birthYear?: number | null;
  showAge?: boolean;
  qLevel?: number | null;
  hiredOn?: string | null;
  certificates?: Certificate[];
  cv?: Cv;
}

// ── Demo workspace ─────────────────────────────────────────────────────────

interface DemoOrg {
  branches: Array<{ id: string; name: string }>;
  departments: Array<{ id: string; name: string; branchId: string | null; managerId: string | null }>;
  teams: Array<{ id: string; name: string; departmentId: string }>;
  seats: Record<string, { departmentId: string | null; teamId: string | null }>;
  profiles: Record<string, ProfileChange>;
  directives: Directive[];
}

const demoKey = 'productivity-demo-org';
const demoId = () => `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const seedDemo = (memberIds: string[]): DemoOrg => {
  // Members are seated round the departments in this order (below), so the first member sits in IT and the second
  // in Office: each manages the department they sit in, as a manager on the map does.
  const departments = [
    { id: 'dd-it', name: 'IT', branchId: 'db-hq', managerId: memberIds[0] ?? null },
    { id: 'dd-office', name: 'Office', branchId: 'db-hq', managerId: memberIds[1] ?? null },
    { id: 'dd-market', name: 'Marketing', branchId: 'db-hq', managerId: null },
    { id: 'dd-plant', name: 'Production', branchId: 'db-plant', managerId: null },
  ];
  const teams = [
    { id: 'dt-web', name: 'Web', departmentId: 'dd-it' },
    { id: 'dt-infra', name: 'Infrastructure', departmentId: 'dd-it' },
  ];
  const seats: DemoOrg['seats'] = {};
  memberIds.forEach((id, index) => {
    const department = departments[index % departments.length];
    seats[id] = { departmentId: department.id, teamId: department.id === 'dd-it' ? teams[index % 2].id : null };
  });
  return {
    branches: [
      { id: 'db-hq', name: 'Head office' },
      { id: 'db-plant', name: 'Plant' },
    ],
    departments,
    teams,
    seats,
    profiles: {},
    directives: [],
  };
};

const readDemo = (memberIds: string[]): DemoOrg => {
  try {
    const stored = localStorage.getItem(demoKey);
    if (stored) return JSON.parse(stored);
  } catch {
    // A broken copy is replaced by a fresh one.
  }
  const seeded = seedDemo(memberIds);
  writeDemo(seeded);
  return seeded;
};

const writeDemo = (org: DemoOrg) => {
  try {
    localStorage.setItem(demoKey, JSON.stringify(org));
  } catch {
    // A private window keeps nothing; the page still works for the visit.
  }
};

/** The same thresholds as the server's org-structure.ts statusOf. */
const statusOf = (counts: Place['counts']): PlaceStatus => {
  if (!counts.people) return 'calm';
  if (counts.over * 3 >= counts.people || counts.late * 2 >= counts.people) return 'strained';
  return counts.over || counts.late ? 'busy' : 'calm';
};

const demoMap = async (change?: (org: DemoOrg) => void): Promise<OrgMap> => {
  const [members, tasks, projects] = await Promise.all([
    peopleService.getMembers(),
    operationsService.getTasks(),
    operationsService.getProjects(),
  ]);
  const active = members.filter((member) => member.isActive !== false);
  const org = readDemo(active.map((member) => member.id));
  if (change) {
    change(org);
    writeDemo(org);
  }
  const today = localDay();
  const loads = new Map(workloadByPerson(tasks, today).map((load) => [load.userId, load]));
  const place = (ids: string[]): Place => {
    const counts = { people: ids.length, over: 0, busy: 0, late: 0 };
    ids.forEach((id) => {
      const load = loads.get(id);
      if (load?.level === 'over') counts.over += 1;
      if (load?.level === 'busy') counts.busy += 1;
      if ((load?.overdue ?? 0) > 0) counts.late += 1;
    });
    return { counts, status: statusOf(counts) };
  };
  const seatOf = (id: string) => org.seats[id] ?? { departmentId: null, teamId: null };
  const department = (row: DemoOrg['departments'][number]): DepartmentNode => {
    const ids = active.filter((m) => seatOf(m.id).departmentId === row.id).map((m) => m.id);
    const teams = org.teams.filter((team) => team.departmentId === row.id);
    return {
      id: row.id,
      name: row.name,
      managerId: row.managerId,
      ...place(ids),
      teams: teams.map((team) => {
        const inTeam = ids.filter((id) => seatOf(id).teamId === team.id);
        return { id: team.id, name: team.name, people: inTeam, ...place(inTeam) };
      }),
      noTeam: ids.filter((id) => !teams.some((team) => team.id === seatOf(id).teamId)),
    };
  };
  const openProjects = projects.filter((p) => !['completed', 'cancelled'].includes(p.status));
  const cards: PersonCard[] = active.map((member, index) => {
    const seat = seatOf(member.id);
    const dept = org.departments.find((d) => d.id === seat.departmentId);
    const team = org.teams.find((t) => t.id === seat.teamId);
    const profile = org.profiles[member.id] ?? {};
    const load = loads.get(member.id);
    const capacity = profile.weeklyCapacityHours ?? WEEKLY_CAPACITY_HOURS;
    const percent = capacity > 0 ? Math.round(((load?.hours ?? 0) / capacity) * 100) : 0;
    const done = tasks.filter((task) => task.assigneeId === member.id && task.status === 'done').length;
    const xp = done * 10 + index * 35;
    let level = 1;
    while ((100 * level * (level + 1)) / 2 <= xp) level += 1;
    return {
      userId: member.id,
      name: memberName(member),
      position: member.position ?? null,
      role: member.role,
      photoUrl: null,
      employeeNumber: profile.employeeNumber ?? `E-${String(index + 1).padStart(3, '0')}`,
      department: dept ? { id: dept.id, name: dept.name } : null,
      team: team ? { id: team.id, name: team.name } : null,
      isManager: dept?.managerId === member.id,
      xp,
      level,
      levelStartsAt: (100 * (level - 1) * level) / 2,
      nextLevelAt: (100 * level * (level + 1)) / 2,
      skills: profile.skills ?? [],
      projects: openProjects
        .filter((p) => tasks.some((task) => task.projectId === p.id && task.assigneeId === member.id && task.status !== 'done'))
        .map((p) => ({ id: p.id, name: p.name })),
      age: null,
      workload: {
        capacity,
        hours: load?.hours ?? 0,
        open: load?.open ?? 0,
        overdue: load?.overdue ?? 0,
        pressure: {
          score: percent > 120 ? 5 : percent > 100 ? 4 : percent >= 80 ? 3 : percent >= 50 ? 2 : 1,
          percent,
          level: percent > 100 ? 'over' : percent >= 80 ? 'busy' : 'free',
          reasons: [],
        },
      },
      feeling: null,
    };
  });
  const everybody = active.map((m) => m.id);
  return {
    today,
    showAge: false,
    cards,
    tree: {
      ...place(everybody),
      branches: org.branches.map((branch) => {
        const floors = org.departments.filter((d) => d.branchId === branch.id).map(department);
        return { id: branch.id, name: branch.name, departments: floors, ...place(floors.flatMap((f) => [...f.noTeam, ...f.teams.flatMap((t) => t.people)])) };
      }),
      unbranched: org.departments.filter((d) => !d.branchId || !org.branches.some((b) => b.id === d.branchId)).map(department),
      noDepartment: everybody.filter((id) => !org.departments.some((d) => d.id === seatOf(id).departmentId)),
      projectTeams: openProjects
        .map((p) => {
          const people = [...new Set(tasks.filter((t) => t.projectId === p.id && t.status !== 'done' && t.assigneeId).map((t) => t.assigneeId as string))];
          return { projectId: p.id, name: p.name, endsOn: p.dueDate ?? null, people, ...place(people) };
        })
        .filter((team) => team.people.length),
    },
  };
};

const demoDirectives = async (change?: (org: DemoOrg) => void): Promise<Directive[]> => {
  const members = await peopleService.getMembers();
  const org = readDemo(members.map((m) => m.id));
  if (change) {
    change(org);
    writeDemo(org);
  }
  const tasks = await operationsService.getTasks();
  return org.directives.map((row) => {
    const counted = tasks.filter((task) => task.projectId && row.projectIds.includes(task.projectId));
    const done = counted.filter((task) => task.status === 'done').length;
    return {
      ...row,
      progress: { projects: row.projectIds.length, total: counted.length, done, percent: counted.length ? Math.round((done / counted.length) * 100) : 0 },
      late: row.status !== 'done' && !!row.dueDate && row.dueDate < localDay(),
    };
  });
};

const changeDirective = (id: string, patch: Partial<Directive>) =>
  demoDirectives((org) => {
    org.directives = org.directives.map((row) => (row.id === id ? { ...row, ...patch } : row));
  }).then((rows) => rows.find((row) => row.id === id)!);

// ── The client ─────────────────────────────────────────────────────────────

const send = async <T>(request: Promise<{ data: T | { data: T } }>): Promise<T> => unwrapApiResponse((await request).data);

/** The card list being fetched right now, if any. */
let cardsInFlight: Promise<PersonCard[]> | null = null;

export const orgService = {
  map: (): Promise<OrgMap> => (isDemoMode() ? demoMap() : send(api.get('/org/map'))),
  /** Where a person has worked; the demo workspace keeps no history. */
  history: (userId: string): Promise<PersonHistory> =>
    isDemoMode()
      ? Promise.resolve({ userId, periods: { position: [], department: [], team: [] }, changes: 0 })
      : send(api.get(`/people/${userId}/history`)),

  /** Two parts of one screen asking at once share the one request, as peopleService.getMembers does. */
  cards: (): Promise<PersonCard[]> => {
    if (isDemoMode()) return demoMap().then((map) => map.cards);
    cardsInFlight ??= send<PersonCard[]>(api.get('/people/cards')).finally(() => {
      cardsInFlight = null;
    });
    return cardsInFlight;
  },

  updateProfile: (userId: string, change: ProfileChange): Promise<PersonCard> =>
    isDemoMode()
      ? demoMap((org) => {
          org.profiles[userId] = { ...(org.profiles[userId] ?? {}), ...change };
          if (change.teamId !== undefined) org.seats[userId] = { departmentId: org.seats[userId]?.departmentId ?? null, teamId: change.teamId };
        }).then((map) => map.cards.find((card) => card.userId === userId)!)
      : send(api.patch(`/people/${userId}/profile`, change)),

  addBranch: (name: string): Promise<OrgMap> =>
    isDemoMode()
      ? demoMap((org) => org.branches.push({ id: demoId(), name: name.trim() }))
      : send(api.post('/org/branches', { name })),

  renameBranch: (id: string, name: string): Promise<OrgMap> =>
    isDemoMode()
      ? demoMap((org) => {
          org.branches = org.branches.map((b) => (b.id === id ? { ...b, name: name.trim() } : b));
        })
      : send(api.patch(`/org/branches/${id}`, { name })),

  removeBranch: (id: string): Promise<OrgMap> =>
    isDemoMode()
      ? demoMap((org) => {
          org.branches = org.branches.filter((b) => b.id !== id);
          org.departments = org.departments.map((d) => (d.branchId === id ? { ...d, branchId: null } : d));
        })
      : send(api.delete(`/org/branches/${id}`)),

  placeDepartment: (departmentId: string, branchId: string | null): Promise<OrgMap> =>
    isDemoMode()
      ? demoMap((org) => {
          org.departments = org.departments.map((d) => (d.id === departmentId ? { ...d, branchId } : d));
        })
      : send(api.patch(`/org/departments/${departmentId}`, { branchId })),

  addTeam: (departmentId: string, name: string): Promise<OrgMap> =>
    isDemoMode()
      ? demoMap((org) => org.teams.push({ id: demoId(), name: name.trim(), departmentId }))
      : send(api.post('/org/teams', { departmentId, name })),

  renameTeam: (id: string, name: string): Promise<OrgMap> =>
    isDemoMode()
      ? demoMap((org) => {
          org.teams = org.teams.map((t) => (t.id === id ? { ...t, name: name.trim() } : t));
        })
      : send(api.patch(`/org/teams/${id}`, { name })),

  removeTeam: (id: string): Promise<OrgMap> =>
    isDemoMode()
      ? demoMap((org) => {
          org.teams = org.teams.filter((t) => t.id !== id);
          Object.values(org.seats).forEach((seat) => {
            if (seat.teamId === id) seat.teamId = null;
          });
        })
      : send(api.delete(`/org/teams/${id}`)),

  /** Into a team (and its department), or into a department with no team. */
  movePerson: (userId: string, to: { teamId?: string | null; departmentId?: string | null }): Promise<OrgMap> =>
    isDemoMode()
      ? demoMap((org) => {
          const team = org.teams.find((t) => t.id === to.teamId);
          org.seats[userId] = { departmentId: team ? team.departmentId : to.departmentId ?? null, teamId: team ? team.id : null };
        })
      : send(api.patch(`/org/people/${userId}`, to)),

  setShowAge: (showAge: boolean): Promise<OrgMap> =>
    isDemoMode() ? demoMap() : send(api.put('/org/settings', { showAge })),

  directives: (): Promise<Directive[]> => (isDemoMode() ? demoDirectives() : send(api.get('/directives'))),

  giveDirective: (input: { title: string; description?: string; dueDate?: string | null; assigneeId: string }): Promise<Directive> =>
    isDemoMode()
      ? demoDirectives((org) =>
          org.directives.unshift({
            id: demoId(),
            title: input.title.trim(),
            description: input.description?.trim() ?? '',
            dueDate: input.dueDate || null,
            createdBy: 'u1',
            assigneeId: input.assigneeId,
            status: 'sent',
            projectIds: [],
            progress: { projects: 0, total: 0, done: 0, percent: 0 },
            late: false,
            projects: [],
            createdAt: new Date().toISOString(),
          }),
        ).then((rows) => rows[0])
      : send(api.post('/directives', input)),

  acceptDirective: (id: string): Promise<Directive> =>
    isDemoMode() ? changeDirective(id, { status: 'accepted', acceptedAt: new Date().toISOString() }) : send(api.post(`/directives/${id}/accept`)),

  linkProject: async (id: string, projectId: string, linked: boolean): Promise<Directive> => {
    if (!isDemoMode()) return send(api.put(`/directives/${id}/projects/${projectId}`, { linked }));
    const projects = await operationsService.getProjects();
    const rows = await demoDirectives();
    const row = rows.find((r) => r.id === id)!;
    const ids = linked ? [...new Set([...row.projectIds, projectId])] : row.projectIds.filter((p) => p !== projectId);
    return changeDirective(id, {
      projectIds: ids,
      projects: ids.map((pid) => {
        const project = projects.find((p) => p.id === pid);
        return { id: pid, name: project?.name ?? '', status: project?.status ?? 'gone' };
      }),
    });
  },

  /** Sends a map draft for an administrator to approve (M13): the moves are made when it is approved. */
  proposeMoves: (moves: Array<{ userId: string; departmentId: string | null; teamId: string | null }>, reason: string) =>
    send<{ id: string; status: string }>(api.post('/requests', { type: 'org_change', moves, reason })),

  /** The organisation's indicators to measure a directive by; none in the demo workspace. */
  directiveIndicators: (): Promise<Array<{ id: string; name: string; unit: string }>> =>
    isDemoMode() ? Promise.resolve([]) : send(api.get('/directives/indicators')),

  linkIndicator: (id: string, indicatorId: string, linked: boolean): Promise<Directive> =>
    send(api.put(`/directives/${id}/indicators/${indicatorId}`, { linked })),

  finishDirective: (id: string): Promise<Directive> =>
    isDemoMode() ? changeDirective(id, { status: 'done', doneAt: new Date().toISOString() }) : send(api.post(`/directives/${id}/done`)),

  /** The organisation's average feeling for a week; null below three answers. */
  averageFeeling: (week: string): Promise<{ week: string; average: number | null }> =>
    isDemoMode() ? Promise.resolve({ week, average: null }) : send(api.get('/checkins/feeling', { params: { week } })),
};
