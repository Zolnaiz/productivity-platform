// The rules of a project's plan (project-plan.ts), one case per rule.
import {
  checklistProgress,
  checklistRefusal,
  cleanLine,
  completionRefusal,
  dependencyRefusal,
  MAX_CHECKLIST_TEXT,
  nextPosition,
  NO_PHASE,
  orderRefusal,
  planProgress,
  PlanStep,
  positionsOf,
  startsNow,
  waitingOn,
} from './project-plan';

const step = (id: string, extra: Partial<PlanStep> = {}): PlanStep => ({ id, status: 'todo', ...extra });
const phases = [
  { id: 'p1', position: 0, dueDate: '2026-11-20' },
  { id: 'p2', position: 1 },
];

describe('project plan', () => {
  describe('waiting for another step', () => {
    it('waits while the prerequisite is open, not once it is done or gone', () => {
      const a = step('a');
      const b = step('b', { dependsOnTaskId: 'a' });
      expect(waitingOn(b, new Map([['a', a]]))).toBe(a);
      expect(waitingOn(b, new Map([['a', { ...a, status: 'done' }]]))).toBeNull();
      expect(waitingOn(b, new Map())).toBeNull();
    });

    it('a finished step waits for nothing', () => {
      expect(waitingOn(step('b', { status: 'done', dependsOnTaskId: 'a' }), new Map([['a', step('a')]]))).toBeNull();
    });
  });

  describe('dependencyRefusal', () => {
    const steps = [step('a'), step('b', { dependsOnTaskId: 'a' }), step('c', { dependsOnTaskId: 'b' })];

    it('allows a step of the same project, and clearing it', () => {
      expect(dependencyRefusal('c', 'a', steps)).toBeNull();
      expect(dependencyRefusal('c', null, steps)).toBeNull();
    });

    it('refuses itself, a step of another project, and a loop through a chain', () => {
      expect(dependencyRefusal('a', 'a', steps)).toBe('self');
      expect(dependencyRefusal('a', 'elsewhere', steps)).toBe('other_project');
      expect(dependencyRefusal('a', 'c', steps)).toBe('cycle');
    });

    it('stops on a loop already in the data instead of walking forever', () => {
      const looped = [step('x', { dependsOnTaskId: 'y' }), step('y', { dependsOnTaskId: 'x' }), step('z')];
      expect(dependencyRefusal('z', 'x', looped)).toBeNull();
    });
  });

  describe('order after a drag', () => {
    const steps = [step('a', { phaseId: 'p1' }), step('b', { phaseId: 'p2' }), step('c')];

    it('accepts the whole plan, with a step moved to another phase', () => {
      const order = { phaseIds: ['p2', 'p1'], steps: { p1: ['b', 'a'], p2: [], [NO_PHASE]: ['c'] } };
      expect(orderRefusal(phases, steps, order)).toBeNull();
      const positions = positionsOf(order);
      expect(positions.phases.get('p2')).toBe(0);
      expect(positions.steps.get('b')).toEqual({ phaseId: 'p1', position: 0 });
      expect(positions.steps.get('c')).toEqual({ phaseId: null, position: 0 });
    });

    it('refuses a stale screen: a missing or repeated step, a missing phase, an unknown bucket', () => {
      expect(orderRefusal(phases, steps, { phaseIds: ['p1', 'p2'], steps: { p1: ['a', 'b'] } })).toBe('mismatch');
      expect(orderRefusal(phases, steps, { phaseIds: ['p1', 'p2'], steps: { p1: ['a', 'a', 'b', 'c'] } })).toBe(
        'mismatch',
      );
      expect(orderRefusal(phases, steps, { phaseIds: ['p1'], steps: { p1: ['a', 'b', 'c'] } })).toBe('mismatch');
      expect(orderRefusal(phases, steps, { phaseIds: ['p1', 'p2'], steps: { p9: ['a', 'b', 'c'] } })).toBe('mismatch');
      expect(orderRefusal(phases, steps, null as never)).toBe('mismatch');
    });

    it('puts a new row after the last one', () => {
      expect(nextPosition([])).toBe(0);
      expect(nextPosition([{ position: 0 }, { position: 4 }, { position: null }])).toBe(5);
    });
  });

  describe('planProgress', () => {
    it('counts finished, late and waiting steps for the project and each phase', () => {
      const steps = [
        step('a', { phaseId: 'p1', status: 'done' }),
        step('b', { phaseId: 'p1', dueDate: '2026-11-01' }),
        step('c', { phaseId: 'p2', dependsOnTaskId: 'b' }),
        step('d', { phaseId: 'gone' }),
      ];
      const progress = planProgress(phases, steps, '2026-11-26');
      expect(progress).toMatchObject({ total: 4, done: 1, percent: 25, overdue: 1, waiting: 1 });
      expect(progress.phases[0]).toMatchObject({ id: 'p1', total: 2, done: 1, percent: 50, late: true });
      expect(progress.phases[1]).toMatchObject({ id: 'p2', total: 1, waiting: 1, late: false });
      // A step whose phase was deleted shows with the unplaced ones rather than vanishing.
      expect(progress.unphased).toMatchObject({ total: 1, percent: 0 });
    });

    it('an empty plan is 0%, not a division by zero', () => {
      expect(planProgress([], [], '2026-11-26')).toMatchObject({ total: 0, percent: 0 });
    });
  });

  describe('startsNow', () => {
    it('names the steps freed by a finished one, not those still waiting on something else', () => {
      const steps = [
        step('a'),
        step('b', { dependsOnTaskId: 'a' }),
        step('c', { dependsOnTaskId: 'a', status: 'done' }),
        step('d', { dependsOnTaskId: 'x' }),
      ];
      expect(startsNow(steps[0], steps).map((s) => s.id)).toEqual(['b']);
    });
  });

  describe('completionRefusal', () => {
    it('in a project that requires approval only approved work becomes done', () => {
      const strict = { requiresApproval: true };
      expect(completionRefusal(strict, { reviewStatus: null }, 'done', 'in_progress')).toBe('approval_required');
      expect(completionRefusal(strict, { reviewStatus: 'approved' }, 'done', 'review')).toBeNull();
      expect(completionRefusal(strict, { reviewStatus: null }, 'in_progress', 'todo')).toBeNull();
      expect(completionRefusal(strict, { reviewStatus: null }, 'done', 'done')).toBeNull();
      expect(completionRefusal({ requiresApproval: false }, {}, 'done', 'todo')).toBeNull();
      expect(completionRefusal(null, {}, 'done', 'todo')).toBeNull();
    });
  });

  describe('checklist', () => {
    it('counts ticked lines', () => {
      expect(checklistProgress([{ doneAt: new Date() }, { doneAt: null }, {}])).toEqual({ total: 3, done: 1 });
    });

    it('the assignee or a manager may change it, nobody else', () => {
      expect(checklistRefusal({ assigneeId: 'u1' }, { id: 'u1', canManageTasks: false })).toBeNull();
      expect(checklistRefusal({ assigneeId: 'u1' }, { id: 'm', canManageTasks: true })).toBeNull();
      expect(checklistRefusal({ assigneeId: 'u1' }, { id: 'u2', canManageTasks: false })).toBe('not_yours');
    });

    it('a line is trimmed text of a sensible length', () => {
      expect(cleanLine('  tighten the bolts ')).toBe('tighten the bolts');
      expect(cleanLine('   ')).toBeNull();
      expect(cleanLine(42)).toBeNull();
      expect(cleanLine('x'.repeat(MAX_CHECKLIST_TEXT + 1))).toBeNull();
    });
  });
});
