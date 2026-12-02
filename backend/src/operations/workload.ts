/**
 * How much work each person is carrying, and whether one more task would be too much (PLAN_V2 M12).
 *
 * A manager giving out work could see who had late tasks on the progress board, but not who was already
 * full: the board counted tasks, and three one-hour tasks are not three two-day ones. This works in hours
 * against a week, the unit a person plans in, and answers the question asked at the moment of assigning:
 * "if I give them this as well, what happens?".
 *
 * Pure functions over tasks the caller has already scoped to one organisation, so the rule is stated as tests
 * (workload.spec.ts) and served by WorkloadService. The web shows the result in the assign dialog; nothing
 * here refuses an assignment. The policy is "warn, then let the manager decide": a block would need the
 * approval matrix of M1, which does not exist yet.
 */

/** Hours a person can give to assigned work in a week, unless their profile says otherwise (people.ts). */
export const WEEKLY_CAPACITY_HOURS = 40;

/**
 * Hours assumed for a task nobody estimated. Without it an unestimated task would weigh nothing, and the
 * easiest way to look free would be never to estimate. Half a working day: an assumption, to be replaced by
 * the organisation's own median once the pilot has estimates to take it from.
 */
export const UNESTIMATED_TASK_HOURS = 4;

/** Open tasks at once before a new one is called "many": the second unfinished task is the owner's concern. */
export const MANY_OPEN_TASKS = 3;

/** Load, as a percentage of the week, at which a person is busy, and above which they are over. */
export const BUSY_FROM_PERCENT = 80;
export const OVER_FROM_PERCENT = 100;

/** Work due within this many days counts towards this week's load. Later work is planned, not carried. */
export const HORIZON_DAYS = 7;

export type LoadLevel = 'free' | 'busy' | 'over';

/** Why assigning one more task to this person deserves a second look. */
export type LoadWarning = 'over_capacity' | 'many_open' | 'has_overdue';

export interface WorkloadTask {
  id: string;
  assigneeId?: string | null;
  status: string;
  dueDate?: string | null;
  estimatedHours?: number | null;
  actualHours?: number | null;
}

export interface PersonWorkload {
  userId: string;
  /** Assigned and not finished, backlog excluded: what the person has said they will do. */
  open: number;
  inProgress: number;
  overdue: number;
  /** Remaining hours of open work that is overdue, due within the horizon, or has no due date but is started. */
  hours: number;
  /** hours / the person's weekly capacity, rounded. */
  percent: number;
  level: LoadLevel;
  /** The capacity it was measured against: the profile's, or WEEKLY_CAPACITY_HOURS. */
  capacity: number;
}

/** A person's weekly capacity; everybody gets the full-time week unless the caller knows better. */
export type CapacityOf = (userId: string) => number;
const fullWeek: CapacityOf = () => WEEKLY_CAPACITY_HOURS;

export interface AssignmentPreview extends PersonWorkload {
  /** The same person with the new task added. */
  after: Pick<PersonWorkload, 'open' | 'hours' | 'percent' | 'level'>;
  warnings: LoadWarning[];
}

/** Statuses that are a promise: backlog is the pile nobody has taken yet, done is finished. */
const COMMITTED = new Set(['todo', 'in_progress', 'review']);

const DAY_MS = 24 * 60 * 60 * 1000;
const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** What is left of a task: its estimate less the hours already logged, never below zero. */
export const remainingHours = (task: Pick<WorkloadTask, 'estimatedHours' | 'actualHours'>) => {
  const estimate = Number(task.estimatedHours) > 0 ? Number(task.estimatedHours) : UNESTIMATED_TASK_HOURS;
  return Math.max(estimate - Math.max(Number(task.actualHours) || 0, 0), 0);
};

export const levelOf = (percent: number): LoadLevel =>
  percent > OVER_FROM_PERCENT ? 'over' : percent >= BUSY_FROM_PERCENT ? 'busy' : 'free';

/** Load against capacity. Nobody available (0 hours, e.g. on leave) with work waiting is shown as 200%. */
const percentOf = (hours: number, capacity: number) =>
  capacity > 0 ? Math.round((hours / capacity) * 100) : hours > 0 ? 200 : 0;

/**
 * Whether a task weighs on this week. Overdue and soon-due work does; work due later does not yet; undated
 * work does only once it is started, because an undated "todo" is a list item, not a commitment for this week.
 */
const weighsThisWeek = (task: WorkloadTask, today: string) => {
  const due = task.dueDate?.slice(0, 10);
  if (due) return due <= addDays(today, HORIZON_DAYS);
  return task.status === 'in_progress' || task.status === 'review';
};

/** Each person's load, for everybody who has open work; `today` is the organisation's calendar day. */
export const workloadByPerson = (tasks: WorkloadTask[], today: string, capacityOf: CapacityOf = fullWeek): PersonWorkload[] => {
  const people = new Map<string, PersonWorkload>();
  for (const task of tasks) {
    if (!task.assigneeId || !COMMITTED.has(task.status)) continue;
    const person =
      people.get(task.assigneeId) ??
      ({ userId: task.assigneeId, open: 0, inProgress: 0, overdue: 0, hours: 0, percent: 0, level: 'free', capacity: 0 } as PersonWorkload);
    person.open += 1;
    if (task.status === 'in_progress') person.inProgress += 1;
    if (task.dueDate && task.dueDate.slice(0, 10) < today) person.overdue += 1;
    if (weighsThisWeek(task, today)) person.hours += remainingHours(task);
    people.set(task.assigneeId, person);
  }
  return [...people.values()]
    .map((person) => {
      const hours = Math.round(person.hours * 10) / 10;
      const capacity = capacityOf(person.userId);
      const percent = percentOf(hours, capacity);
      return { ...person, hours, percent, level: levelOf(percent), capacity };
    })
    .sort((a, b) => b.percent - a.percent || b.overdue - a.overdue || a.userId.localeCompare(b.userId));
};

/**
 * What giving `task` to each of `candidates` would do: their load before and after, and the warnings. People
 * with no open work are included as free, so the dialog can show the quietest person first.
 */
export const previewAssignment = (
  tasks: WorkloadTask[],
  candidates: string[],
  task: Pick<WorkloadTask, 'dueDate' | 'estimatedHours' | 'status'>,
  today: string,
  capacityOf: CapacityOf = fullWeek,
): AssignmentPreview[] => {
  const loads = new Map(workloadByPerson(tasks, today, capacityOf).map((person) => [person.userId, person]));
  const addsHours = weighsThisWeek({ id: '', status: task.status || 'todo', dueDate: task.dueDate }, today)
    ? remainingHours({ estimatedHours: task.estimatedHours, actualHours: 0 })
    : 0;

  return candidates
    .map((userId): AssignmentPreview => {
      const now =
        loads.get(userId) ?? {
          userId, open: 0, inProgress: 0, overdue: 0, hours: 0, percent: 0, level: 'free' as LoadLevel, capacity: capacityOf(userId),
        };
      const hours = Math.round((now.hours + addsHours) * 10) / 10;
      const percent = percentOf(hours, now.capacity);
      const after = { open: now.open + 1, hours, percent, level: levelOf(percent) };
      const warnings: LoadWarning[] = [];
      if (percent > OVER_FROM_PERCENT) warnings.push('over_capacity');
      if (now.open >= MANY_OPEN_TASKS) warnings.push('many_open');
      if (now.overdue > 0) warnings.push('has_overdue');
      return { ...now, after, warnings };
    })
    .sort((a, b) => a.after.percent - b.after.percent || a.warnings.length - b.warnings.length);
};

// ── Moving work from the overloaded to the free (PLAN_V2 M12: "ажлыг нэг товчоор шилжүүлэх") ────────────

export interface MoveSuggestion {
  taskId: string;
  fromUserId: string;
  toUserId: string;
  /** Hours the task moves. */
  hours: number;
  /** Each side's load after the move, in percent of their own capacity. */
  fromPercent: number;
  toPercent: number;
}

/** How many moves are suggested at once: a short list somebody will actually read. */
export const MAX_SUGGESTIONS = 5;

/**
 * Which not-yet-started tasks could go from somebody over capacity to somebody with room, so that the receiver
 * stays below "busy". Only `todo` work moves: started work belongs to whoever started it. The biggest task first,
 * the freest person first, each move counted before the next is chosen, until the giver is no longer over.
 * Nothing moves by itself; a manager presses the button (PATCH /tasks/:id).
 */
export const suggestMoves = (
  tasks: WorkloadTask[],
  candidates: string[],
  today: string,
  capacityOf: CapacityOf = fullWeek,
): MoveSuggestion[] => {
  const hours = new Map<string, number>(candidates.map((id) => [id, 0]));
  workloadByPerson(tasks, today, capacityOf).forEach((load) => hours.set(load.userId, load.hours));
  const percent = (userId: string) => percentOf(hours.get(userId) ?? 0, capacityOf(userId));
  const suggestions: MoveSuggestion[] = [];

  const givers = [...hours.keys()].filter((id) => percent(id) > OVER_FROM_PERCENT).sort((a, b) => percent(b) - percent(a));
  for (const from of givers) {
    const movable = tasks
      .filter((task) => task.assigneeId === from && task.status === 'todo' && weighsThisWeek(task, today))
      .map((task) => ({ task, hours: remainingHours(task) }))
      .sort((a, b) => b.hours - a.hours || a.task.id.localeCompare(b.task.id));
    for (const { task, hours: moving } of movable) {
      if (percent(from) <= OVER_FROM_PERCENT || suggestions.length >= MAX_SUGGESTIONS) break;
      const to = candidates
        .filter((id) => id !== from && capacityOf(id) > 0)
        .map((id) => ({ id, after: percentOf((hours.get(id) ?? 0) + moving, capacityOf(id)) }))
        .filter((option) => option.after < BUSY_FROM_PERCENT)
        .sort((a, b) => a.after - b.after || a.id.localeCompare(b.id))[0];
      if (!to) continue;
      hours.set(from, (hours.get(from) ?? 0) - moving);
      hours.set(to.id, (hours.get(to.id) ?? 0) + moving);
      suggestions.push({ taskId: task.id, fromUserId: from, toUserId: to.id, hours: moving, fromPercent: percent(from), toPercent: to.after });
    }
  }
  return suggestions;
};

// ── The organisation's rule when giving out work (PLAN_V2 M12: "анхааруулах" or "хязгаар") ──────────────

export interface AssignmentPolicy {
  /** warn: say so and let the manager decide (the default); limit: refuse past the limits below. */
  mode: 'warn' | 'limit';
  /** Open tasks the person may hold after this one. */
  maxOpen: number;
  /** Load in percent of their capacity after this one. */
  maxPercent: number;
}

export const DEFAULT_POLICY: AssignmentPolicy = { mode: 'warn', maxOpen: 5, maxPercent: 120 };

/** The policy from organization.settings.workload, anything unreadable falling back to the default. */
export const policyFrom = (settings: Record<string, unknown> | null | undefined): AssignmentPolicy => {
  const raw = (settings?.workload ?? {}) as Record<string, unknown>;
  const whole = (value: unknown, min: number, max: number, fallback: number) => {
    const number = Math.round(Number(value));
    return Number.isFinite(number) && number >= min && number <= max ? number : fallback;
  };
  return {
    mode: raw.mode === 'limit' ? 'limit' : 'warn',
    maxOpen: whole(raw.maxOpen, 1, 50, DEFAULT_POLICY.maxOpen),
    maxPercent: whole(raw.maxPercent, 50, 300, DEFAULT_POLICY.maxPercent),
  };
};

/**
 * Whether the organisation's rule refuses this assignment. Under `limit`, only somebody who may override
 * (workload:override, administrators) gives work past it; everybody else is told why.
 */
export const limitRefusal = (
  preview: Pick<AssignmentPreview, 'after'>,
  policy: AssignmentPolicy,
  mayOverride: boolean,
): 'over_limit' | null =>
  policy.mode === 'limit' && !mayOverride && (preview.after.percent > policy.maxPercent || preview.after.open > policy.maxOpen)
    ? 'over_limit'
    : null;

// ── What if (STATUS M&E 5; the national model's Simulation and Diff sheets, on a team's week) ─────────────────

/** A change tried on paper: tasks given to somebody else, and people's weekly hours changed (leave, part time). */
export interface WorkloadWhatIf {
  moves: Array<{ taskId: string; toUserId: string }>;
  /** userId → weekly hours. */
  capacity: Record<string, number>;
}

/** At most this many changes in one what-if: a plan for the week, not a reorganisation. */
export const MAX_WHAT_IF_CHANGES = 50;

/** The what-if as sent, or the field that is wrong: only the organisation's own tasks and people. */
export const cleanWhatIf = (
  input: Record<string, unknown> | null | undefined,
  members: Set<string>,
  taskIds: Set<string>,
): WorkloadWhatIf | { invalid: string } => {
  const raw = input ?? {};
  const moves = Array.isArray(raw.moves) ? raw.moves : [];
  const capacity = raw.capacity && typeof raw.capacity === 'object' && !Array.isArray(raw.capacity) ? (raw.capacity as Record<string, unknown>) : {};
  if (moves.length + Object.keys(capacity).length > MAX_WHAT_IF_CHANGES) return { invalid: 'changes' };
  const cleanMoves: WorkloadWhatIf['moves'] = [];
  for (const move of moves) {
    if (!move || !taskIds.has(move.taskId) || !members.has(move.toUserId)) return { invalid: 'moves' };
    cleanMoves.push({ taskId: move.taskId, toUserId: move.toUserId });
  }
  const cleanCapacity: Record<string, number> = {};
  for (const [userId, hours] of Object.entries(capacity)) {
    const value = Number(hours);
    if (!members.has(userId) || !Number.isFinite(value) || value < 0 || value > 80) return { invalid: 'capacity' };
    cleanCapacity[userId] = value;
  }
  return { moves: cleanMoves, capacity: cleanCapacity };
};

type LoadFigures = Pick<PersonWorkload, 'open' | 'hours' | 'percent' | 'level' | 'capacity'>;

/** The spread of loads: the standard deviation of percents. Lower is an evener week. */
const spread = (percents: number[]) => {
  if (!percents.length) return 0;
  const mean = percents.reduce((sum, value) => sum + value, 0) / percents.length;
  return Math.round(Math.sqrt(percents.reduce((sum, value) => sum + (value - mean) ** 2, 0) / percents.length));
};

/**
 * The team's week as it is (baseline) and with the what-if applied (simulated), person by person, the difference,
 * and what it does to the team: how many are over capacity, the heaviest load, and how uneven the week is.
 * Nothing is saved; the moves are made afterwards, task by task, with the existing assignment.
 */
export const simulateWorkload = (
  tasks: WorkloadTask[],
  people: string[],
  today: string,
  capacityOf: CapacityOf,
  whatIf: WorkloadWhatIf,
) => {
  const movedTo = new Map(whatIf.moves.map((move) => [move.taskId, move.toUserId]));
  const simulatedCapacity: CapacityOf = (userId) => whatIf.capacity[userId] ?? capacityOf(userId);
  const before = new Map(workloadByPerson(tasks, today, capacityOf).map((load) => [load.userId, load]));
  const after = new Map(
    workloadByPerson(
      tasks.map((task) => (movedTo.has(task.id) ? { ...task, assigneeId: movedTo.get(task.id) } : task)),
      today,
      simulatedCapacity,
    ).map((load) => [load.userId, load]),
  );
  const empty = (capacity: number): LoadFigures => ({ open: 0, hours: 0, percent: 0, level: 'free', capacity });
  const figures = (load: PersonWorkload | undefined, capacity: number): LoadFigures =>
    load ? { open: load.open, hours: load.hours, percent: load.percent, level: load.level, capacity: load.capacity } : empty(capacity);

  const ids = [...new Set([...people, ...before.keys(), ...after.keys()])];
  const rows = ids
    .map((userId) => {
      const baseline = figures(before.get(userId), capacityOf(userId));
      const simulated = figures(after.get(userId), simulatedCapacity(userId));
      return {
        userId,
        baseline,
        simulated,
        difference: { hours: Math.round((simulated.hours - baseline.hours) * 10) / 10, percent: simulated.percent - baseline.percent },
      };
    })
    .sort((a, b) => b.simulated.percent - a.simulated.percent || a.userId.localeCompare(b.userId));

  const team = (side: 'baseline' | 'simulated') => {
    const percents = rows.map((row) => row[side].percent);
    return {
      over: rows.filter((row) => row[side].level === 'over').length,
      busiest: percents.length ? Math.max(...percents) : 0,
      spread: spread(percents),
    };
  };
  return { today, people: rows, baseline: team('baseline'), simulated: team('simulated') };
};
