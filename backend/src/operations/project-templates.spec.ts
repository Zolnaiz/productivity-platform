/** Unit tests for project-templates.ts: saving a project's plan as a template and laying it out again. */
import { anchorOf, cleanTemplateName, layOut, stepCount, templateFrom } from './project-templates';

const phases = [
  { id: 'build', name: 'Build', position: 1, dueDate: '2026-03-20' },
  { id: 'design', name: 'Design', position: 0, dueDate: '2026-03-10' },
];
const steps = [
  { id: 's2', title: 'Weld frame', phaseId: 'build', position: 0, dueDate: '2026-03-15', estimatedHours: 6, priority: 'high', dependsOnTaskId: 's1' },
  { id: 's1', title: 'Drawings', phaseId: 'design', position: 0, dueDate: '2026-03-05', estimatedHours: 4 },
  { id: 's3', title: 'Paint', phaseId: null, position: 0, dueDate: null, priority: 'nonsense' },
];

describe('project templates', () => {
  it('keeps phases in order, dates as days after the start, and a prerequisite by its place', () => {
    const plan = templateFrom('2026-03-01', phases, steps, new Map([['s1', ['Sketch', 'Check sizes']]]));
    expect(plan.phases.map((phase) => phase.name)).toEqual(['Design', 'Build']);
    expect(plan.phases[0]).toMatchObject({ dueOffsetDays: 9 });
    expect(plan.phases[0].steps[0]).toMatchObject({ title: 'Drawings', dueOffsetDays: 4, checklist: ['Sketch', 'Check sizes'], dependsOn: null });
    expect(plan.phases[1].steps[0]).toMatchObject({ title: 'Weld frame', dueOffsetDays: 14, dependsOn: 0, priority: 'high', estimatedHours: 6 });
    expect(plan.unphased[0]).toMatchObject({ title: 'Paint', dueOffsetDays: null, priority: 'medium' });
    expect(stepCount(plan)).toBe(3);
  });

  it('counts from the project start, or the earliest date, or today', () => {
    expect(anchorOf('2026-02-01', phases, steps, '2026-12-02')).toBe('2026-02-01');
    expect(anchorOf(null, phases, steps, '2026-12-02')).toBe('2026-03-05');
    expect(anchorOf(null, [], [], '2026-12-02')).toBe('2026-12-02');
  });

  it('lays the plan out from a new start, the prerequisite pointing at the new step', () => {
    const plan = templateFrom('2026-03-01', phases, steps, new Map());
    const laid = layOut(plan, '2026-06-01');
    expect(laid.phases).toEqual([
      { name: 'Design', position: 0, dueDate: '2026-06-10' },
      { name: 'Build', position: 1, dueDate: '2026-06-20' },
    ]);
    expect(laid.steps.map((step) => [step.title, step.phaseIndex, step.dueDate, step.dependsOn])).toEqual([
      ['Drawings', 0, '2026-06-05', null],
      ['Weld frame', 1, '2026-06-15', 0],
      ['Paint', null, null, null],
    ]);
  });

  it('needs a name of two letters or more', () => {
    expect(cleanTemplateName('  Kitchen fit-out ')).toBe('Kitchen fit-out');
    expect(cleanTemplateName('x')).toBeNull();
    expect(cleanTemplateName(42)).toBeNull();
  });
});
