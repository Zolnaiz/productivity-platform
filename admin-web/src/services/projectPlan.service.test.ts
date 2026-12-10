/**
 * Unit test for projectPlan.service.ts: the server routes for phases, steps and checklists, and the demo
 * workspace's plan in this browser - phases, a step's place and what it waits on, the order, and checklist lines.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  demo: false,
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  getProjects: vi.fn(),
  getTasks: vi.fn(),
}));

vi.mock('./api', () => ({
  api: { get: mocks.get, post: mocks.post, patch: mocks.patch, put: mocks.put, delete: mocks.delete },
  isDemoMode: () => mocks.demo,
  unwrapApiResponse: (body: { data?: unknown }) => (body && typeof body === 'object' && 'data' in body ? body.data : body),
}));
vi.mock('./operations.service', () => ({
  operationsService: { getProjects: mocks.getProjects, getTasks: mocks.getTasks },
}));

const load = async () => (await import('./projectPlan.service')).projectPlanService;

const task = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Step ${id}`,
  projectId: 'p1',
  status: 'todo',
  estimatedHours: 1,
  actualHours: 0,
  ...over,
});

describe('projectPlanService', () => {
  beforeEach(() => {
    vi.resetModules();
    Object.values(mocks).forEach((mock) => typeof mock === 'function' && mock.mockReset());
    localStorage.clear();
    mocks.demo = false;
    mocks.getProjects.mockResolvedValue([{ id: 'p1', name: 'Line 2 layout', requiresApproval: true, dueDate: '2027-01-31' }]);
    mocks.getTasks.mockResolvedValue([task('a'), task('b'), task('other', { projectId: 'p2' })]);
  });

  it('takes each change to its server route and unwraps the answer', async () => {
    const service = await load();
    for (const method of ['get', 'post', 'patch', 'put', 'delete'] as const) mocks[method].mockResolvedValue({ data: { data: 'ok' } });

    await expect(service.plan('p1')).resolves.toBe('ok');
    expect(mocks.get).toHaveBeenLastCalledWith('/projects/p1/plan');
    await service.addPhase('p1', { name: 'Design' });
    expect(mocks.post).toHaveBeenLastCalledWith('/projects/p1/phases', { name: 'Design' });
    await service.updatePhase('p1', 'ph1', { dueDate: null });
    expect(mocks.patch).toHaveBeenLastCalledWith('/projects/p1/phases/ph1', { dueDate: null });
    await service.removePhase('p1', 'ph1');
    expect(mocks.delete).toHaveBeenLastCalledWith('/projects/p1/phases/ph1');
    await service.reorder('p1', { phaseIds: ['ph1'], steps: {} });
    expect(mocks.put).toHaveBeenLastCalledWith('/projects/p1/plan/order', { phaseIds: ['ph1'], steps: {} });
    await service.placeStep('p1', 'a', { dependsOnTaskId: 'b' });
    expect(mocks.patch).toHaveBeenLastCalledWith('/projects/p1/steps/a', { dependsOnTaskId: 'b' });
    await service.addLine('a', 'Order bolts');
    expect(mocks.post).toHaveBeenLastCalledWith('/tasks/a/checklist', { text: 'Order bolts' });
    await service.updateLine('a', 'l1', { done: true });
    expect(mocks.patch).toHaveBeenLastCalledWith('/tasks/a/checklist/l1', { done: true });
    await service.removeLine('a', 'l1');
    expect(mocks.delete).toHaveBeenLastCalledWith('/tasks/a/checklist/l1');
  });

  describe('in the demo workspace', () => {
    beforeEach(() => {
      mocks.demo = true;
    });

    it('builds the plan from the project’s own tasks', async () => {
      const plan = await (await load()).plan('p1');

      expect(plan.project).toEqual({ id: 'p1', name: 'Line 2 layout', requiresApproval: true, dueDate: '2027-01-31' });
      expect(plan.steps.map((step) => step.id)).toEqual(['a', 'b']);
      expect(plan.steps[0]).toMatchObject({ waitingOn: null, checklist: { total: 0, done: 0 } });
      expect(plan.phases).toEqual([]);
    });

    it('adds, renames and removes phases, leaving a removed phase’s steps in no phase', async () => {
      const service = await load();
      let plan = await service.addPhase('p1', { name: '  Design  ', dueDate: '2026-12-20' });
      plan = await service.addPhase('p1', { name: 'Build' });
      expect(plan.phases.map((phase) => phase.name)).toEqual(['Design', 'Build']);
      const [design, build] = plan.phases;

      plan = await service.updatePhase('p1', build.id, { name: 'Install' });
      expect(plan.phases.map((phase) => phase.name)).toEqual(['Design', 'Install']);

      plan = await service.placeStep('p1', 'a', { phaseId: design.id });
      expect(plan.steps.find((step) => step.id === 'a')?.phaseId).toBe(design.id);

      plan = await service.removePhase('p1', design.id);
      expect(plan.phases.map((phase) => phase.name)).toEqual(['Install']);
      expect(plan.steps.find((step) => step.id === 'a')?.phaseId).toBeNull();
    });

    it('says what a step is waiting on, and puts phases and steps in the order given', async () => {
      const service = await load();
      await service.addPhase('p1', { name: 'Design' });
      let plan = await service.addPhase('p1', { name: 'Build' });
      const [design, build] = plan.phases;

      plan = await service.placeStep('p1', 'b', { dependsOnTaskId: 'a' });
      expect(plan.steps.find((step) => step.id === 'b')?.waitingOn).toBe('a');

      plan = await service.reorder('p1', { phaseIds: [build.id, design.id], steps: { [build.id]: ['b', 'a'] } });
      expect(plan.phases.map((phase) => phase.name)).toEqual(['Build', 'Design']);
      expect(plan.steps.map((step) => step.id)).toEqual(['b', 'a']);
      // The order keeps what a step waits on.
      expect(plan.steps.find((step) => step.id === 'b')?.dependsOnTaskId).toBe('a');
    });

    it('keeps a step’s checklist, ticks lines off and back, and counts them on the plan', async () => {
      const service = await load();
      let lines = await service.addLine('a', '  Order bolts  ');
      lines = await service.addLine('a', 'Book the crane');
      expect(lines.map((line) => line.text)).toEqual(['Order bolts', 'Book the crane']);

      lines = await service.updateLine('a', lines[0].id, { done: true });
      expect(lines[0]).toMatchObject({ doneBy: 'u1', doneAt: expect.any(String) });
      expect((await service.plan('p1')).steps.find((step) => step.id === 'a')?.checklist).toEqual({ total: 2, done: 1 });

      lines = await service.updateLine('a', lines[0].id, { done: false, text: 'Order M8 bolts' });
      expect(lines[0]).toMatchObject({ text: 'Order M8 bolts', doneAt: null, doneBy: null });

      lines = await service.removeLine('a', lines[1].id);
      expect(lines.map((line) => line.text)).toEqual(['Order M8 bolts']);
      expect(await service.checklist('a')).toHaveLength(1);
      expect(mocks.get).not.toHaveBeenCalled();
    });

    it('starts from an empty plan when the stored one is broken', async () => {
      localStorage.setItem('productivity-demo-plan', '{not json');

      const plan = await (await load()).plan('p1');

      expect(plan.phases).toEqual([]);
    });
  });
});
