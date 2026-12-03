/** Unit test for workload.ts: each person's load in hours, and what one more task would do. */
import {
  cleanWhatIf,
  simulateWorkload,
  MANY_OPEN_TASKS,
  UNESTIMATED_TASK_HOURS,
  WorkloadTask,
  levelOf,
  previewAssignment,
  remainingHours,
  workloadByPerson,
  suggestMoves,
  policyFrom,
  limitRefusal,
  DEFAULT_POLICY,
} from './workload';

const today = '2026-11-25';
let n = 0;
const task = (over: Partial<WorkloadTask>): WorkloadTask => ({
  id: `t${++n}`,
  assigneeId: 'ana',
  status: 'todo',
  dueDate: '2026-11-27',
  estimatedHours: 8,
  actualHours: 0,
  ...over,
});

describe('remainingHours', () => {
  it('is the estimate less the hours logged, never below zero', () => {
    expect(remainingHours({ estimatedHours: 8, actualHours: 3 })).toBe(5);
    expect(remainingHours({ estimatedHours: 2, actualHours: 5 })).toBe(0);
  });

  it('counts an unestimated task as the default, so not estimating does not make anybody look free', () => {
    expect(remainingHours({ estimatedHours: 0, actualHours: 0 })).toBe(UNESTIMATED_TASK_HOURS);
    expect(remainingHours({ estimatedHours: null, actualHours: null })).toBe(UNESTIMATED_TASK_HOURS);
  });
});

describe('levelOf', () => {
  it('is free below 80%, busy from 80% to 100%, over above 100%', () => {
    expect(levelOf(79)).toBe('free');
    expect(levelOf(80)).toBe('busy');
    expect(levelOf(100)).toBe('busy');
    expect(levelOf(101)).toBe('over');
  });
});

describe('workloadByPerson', () => {
  it('adds the remaining hours of open work due this week, against a 40-hour week', () => {
    const [ana] = workloadByPerson([task({ estimatedHours: 16 }), task({ estimatedHours: 16 })], today);
    expect(ana).toMatchObject({ userId: 'ana', open: 2, hours: 32, percent: 80, level: 'busy' });
  });

  it('leaves out finished work, the backlog and unassigned tasks', () => {
    const loads = workloadByPerson(
      [task({ status: 'done' }), task({ status: 'backlog' }), task({ assigneeId: null }), task({})],
      today,
    );
    expect(loads).toHaveLength(1);
    expect(loads[0]).toMatchObject({ open: 1, hours: 8 });
  });

  it('counts work due after the week as open but not as this week’s hours', () => {
    const [ana] = workloadByPerson([task({ dueDate: '2026-12-20' })], today);
    expect(ana).toMatchObject({ open: 1, hours: 0, level: 'free' });
  });

  it('counts overdue work, and its hours, because it is still to be done', () => {
    const [ana] = workloadByPerson([task({ dueDate: '2026-11-20', estimatedHours: 6 })], today);
    expect(ana).toMatchObject({ overdue: 1, hours: 6 });
  });

  it('counts undated work only once it is started', () => {
    const loads = workloadByPerson(
      [task({ dueDate: null, status: 'todo' }), task({ dueDate: null, status: 'in_progress', estimatedHours: 5 })],
      today,
    );
    expect(loads[0]).toMatchObject({ open: 2, inProgress: 1, hours: 5 });
  });

  it('lists the most loaded first', () => {
    const loads = workloadByPerson(
      [task({ assigneeId: 'bat', estimatedHours: 4 }), task({ assigneeId: 'ana', estimatedHours: 30 })],
      today,
    );
    expect(loads.map((p) => p.userId)).toEqual(['ana', 'bat']);
  });
});

describe('previewAssignment', () => {
  const newTask = { dueDate: '2026-11-28', estimatedHours: 12, status: 'todo' };

  it('shows each candidate before and after, quietest first, people with no work included', () => {
    const preview = previewAssignment([task({ estimatedHours: 32 })], ['ana', 'bat'], newTask, today);
    expect(preview.map((p) => p.userId)).toEqual(['bat', 'ana']);
    expect(preview[0]).toMatchObject({ open: 0, after: { open: 1, hours: 12, percent: 30, level: 'free' }, warnings: [] });
    expect(preview[1]).toMatchObject({ hours: 32, after: { hours: 44, percent: 110, level: 'over' } });
  });

  it('warns when the task would take the person over a week', () => {
    const [ana] = previewAssignment([task({ estimatedHours: 32 })], ['ana'], newTask, today);
    expect(ana.warnings).toContain('over_capacity');
  });

  it(`warns when the person already has ${MANY_OPEN_TASKS} unfinished tasks, however small`, () => {
    const small = Array.from({ length: MANY_OPEN_TASKS }, () => task({ estimatedHours: 1 }));
    const [ana] = previewAssignment(small, ['ana'], newTask, today);
    expect(ana.warnings).toEqual(['many_open']);
  });

  it('warns when the person has late work', () => {
    const [ana] = previewAssignment([task({ dueDate: '2026-11-01', estimatedHours: 1 })], ['ana'], newTask, today);
    expect(ana.warnings).toEqual(['has_overdue']);
  });

  it('adds no hours this week for a task due later, but still counts it as open', () => {
    const [ana] = previewAssignment([], ['ana'], { ...newTask, dueDate: '2027-01-15' }, today);
    expect(ana.after).toMatchObject({ open: 1, hours: 0 });
  });
});

describe('workload against each person’s own capacity (people.ts)', () => {
  const tasks = [{ id: 't', assigneeId: 'part', status: 'in_progress', estimatedHours: 16 }];
  it('a part-timer with 16 hours is busy on a 20-hour week, free on the default 40', () => {
    expect(workloadByPerson(tasks, '2026-11-26')[0]).toMatchObject({ percent: 40, capacity: 40 });
    expect(workloadByPerson(tasks, '2026-11-26', () => 20)[0]).toMatchObject({ percent: 80, level: 'busy', capacity: 20 });
  });
  it('somebody on leave (0 hours) with work is over, and the preview says so', () => {
    expect(workloadByPerson(tasks, '2026-11-26', () => 0)[0]).toMatchObject({ percent: 200, level: 'over' });
    const [preview] = previewAssignment([], ['away'], { status: 'todo', estimatedHours: 2, dueDate: '2026-11-27' }, '2026-11-26', () => 0);
    expect(preview.warnings).toContain('over_capacity');
  });
});

describe('moving work from the overloaded to the free', () => {
  const day = '2026-11-26';
  const due = '2026-11-27';
  const tasks = [
    { id: 'started', assigneeId: 'full', status: 'in_progress', estimatedHours: 30, dueDate: due },
    { id: 'big', assigneeId: 'full', status: 'todo', estimatedHours: 12, dueDate: due },
    { id: 'small', assigneeId: 'full', status: 'todo', estimatedHours: 4, dueDate: due },
    { id: 'theirs', assigneeId: 'half', status: 'todo', estimatedHours: 10, dueDate: due },
  ];

  it('suggests the biggest unstarted task to the freest person, and stops once the giver is no longer over', () => {
    // full: 46 h of 40 (115%); free: nothing; half: 10 h.
    const moves = suggestMoves(tasks, ['full', 'free', 'half'], day);
    expect(moves).toEqual([{ taskId: 'big', fromUserId: 'full', toUserId: 'free', hours: 12, fromPercent: 85, toPercent: 30 }]);
  });

  it('never moves started work, and never fills the receiver to busy', () => {
    expect(suggestMoves([tasks[0]], ['full', 'free'], day)).toEqual([]);
    // Neither 12 nor 4 hours fits below 80% of a 4-hour week.
    expect(suggestMoves(tasks, ['full', 'tiny'], day, (id) => (id === 'tiny' ? 4 : 40))).toEqual([]);
  });
});

describe('the organisation’s assignment rule', () => {
  const after = (percent: number, open: number) => ({ after: { percent, open, hours: 0, level: 'over' as const } });

  it('reads the setting, falling back to "warn"', () => {
    expect(policyFrom(undefined)).toEqual(DEFAULT_POLICY);
    expect(policyFrom({ workload: { mode: 'limit', maxOpen: 3, maxPercent: 'x' } })).toEqual({ mode: 'limit', maxOpen: 3, maxPercent: 120 });
  });

  it('under "limit" refuses past either limit unless the person may override; "warn" never refuses', () => {
    const limit = { mode: 'limit' as const, maxOpen: 3, maxPercent: 120 };
    expect(limitRefusal(after(130, 2), limit, false)).toBe('over_limit');
    expect(limitRefusal(after(60, 4), limit, false)).toBe('over_limit');
    expect(limitRefusal(after(130, 4), limit, true)).toBeNull();
    expect(limitRefusal(after(100, 3), limit, false)).toBeNull();
    expect(limitRefusal(after(300, 9), DEFAULT_POLICY, false)).toBeNull();
  });
});

describe('the workload what-if', () => {
  // Due within the week, 10 h each: Bat carries 50 h of a 40 h week, Saraa none.
  const week = Array.from({ length: 5 }, (_, i) => ({
    id: `t${i}`,
    assigneeId: 'bat',
    status: 'todo',
    dueDate: '2026-12-03',
    estimatedHours: 10,
  }));
  const forty = () => 40;

  it('moves work on paper and shows both weeks, the difference and the team', () => {
    const result = simulateWorkload(week, ['bat', 'saraa'], '2026-12-01', forty, {
      moves: [{ taskId: 't0', toUserId: 'saraa' }, { taskId: 't1', toUserId: 'saraa' }],
      capacity: {},
    });
    const bat = result.people.find((row) => row.userId === 'bat');
    const saraa = result.people.find((row) => row.userId === 'saraa');
    expect(bat?.baseline).toMatchObject({ hours: 50, percent: 125, level: 'over' });
    expect(bat?.simulated).toMatchObject({ hours: 30, percent: 75, level: 'free' });
    expect(saraa?.difference).toEqual({ hours: 20, percent: 50 });
    expect(result.baseline).toMatchObject({ over: 1, busiest: 125 });
    expect(result.simulated).toMatchObject({ over: 0, busiest: 75 });
    expect(result.simulated.spread).toBeLessThan(result.baseline.spread);
  });

  it('takes a change of capacity, such as half a week off', () => {
    const result = simulateWorkload(week.slice(0, 2), ['bat'], '2026-12-01', forty, { moves: [], capacity: { bat: 20 } });
    expect(result.people[0].simulated).toMatchObject({ capacity: 20, percent: 100, level: 'busy' });
  });

  it('accepts only the organisation’s own tasks and people', () => {
    const members = new Set(['bat', 'saraa']);
    const tasks = new Set(['t0']);
    expect(cleanWhatIf({ moves: [{ taskId: 't0', toUserId: 'saraa' }], capacity: { bat: 32 } }, members, tasks)).toEqual({
      moves: [{ taskId: 't0', toUserId: 'saraa' }],
      capacity: { bat: 32 },
    });
    expect(cleanWhatIf({ moves: [{ taskId: 'other', toUserId: 'saraa' }] }, members, tasks)).toEqual({ invalid: 'moves' });
    expect(cleanWhatIf({ capacity: { stranger: 10 } }, members, tasks)).toEqual({ invalid: 'capacity' });
    expect(cleanWhatIf({ capacity: { bat: 99 } }, members, tasks)).toEqual({ invalid: 'capacity' });
  });
});
