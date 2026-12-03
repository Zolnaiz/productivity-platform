// The web copy of the plan rules (plan.ts) against the same cases as backend project-plan.spec.ts.
import { describe, expect, it } from 'vitest';
import { dependencyAllowed, movePhase, moveStep, NO_PHASE, orderOf, planProgress, PlanStepLike } from './plan';

const step = (id: string, extra: Partial<PlanStepLike> = {}): PlanStepLike => ({ id, status: 'todo', ...extra });
const phases = [
  { id: 'p1', name: 'Design', position: 0, dueDate: '2026-11-20' },
  { id: 'p2', name: 'Build', position: 1 },
];

describe('plan rules (web copy)', () => {
  it('counts progress like the server', () => {
    const steps = [
      step('a', { phaseId: 'p1', status: 'done' }),
      step('b', { phaseId: 'p1', dueDate: '2026-11-01' }),
      step('c', { phaseId: 'p2', dependsOnTaskId: 'b' }),
      step('d', { phaseId: 'gone' }),
    ];
    const progress = planProgress(phases, steps, '2026-11-26');
    expect(progress).toMatchObject({ total: 4, done: 1, percent: 25, overdue: 1, waiting: 1 });
    expect(progress.phases[0]).toMatchObject({ percent: 50, late: true });
    expect(progress.unphased.total).toBe(1);
  });

  it('refuses itself and loops as prerequisites', () => {
    const steps = [step('a'), step('b', { dependsOnTaskId: 'a' })];
    expect(dependencyAllowed('b', 'a', steps)).toBe(true);
    expect(dependencyAllowed('a', 'a', steps)).toBe(false);
    expect(dependencyAllowed('a', 'b', steps)).toBe(false);
  });

  it('builds the order as drawn and moves steps and phases', () => {
    const steps = [step('a', { phaseId: 'p1', position: 1 }), step('b', { phaseId: 'p1', position: 0 }), step('c')];
    const order = orderOf(phases, steps);
    expect(order).toEqual({ phaseIds: ['p1', 'p2'], steps: { p1: ['b', 'a'], p2: [], [NO_PHASE]: ['c'] } });
    expect(moveStep(order, 'c', 'p1', 'b').steps.p1).toEqual(['c', 'b', 'a']);
    expect(moveStep(order, 'b', 'p2', null).steps).toMatchObject({ p1: ['a'], p2: ['b'] });
    expect(movePhase(order, 'p2', -1).phaseIds).toEqual(['p2', 'p1']);
    expect(movePhase(order, 'p1', -1)).toBe(order);
  });
});
