/**
 * Unit test for org.service.ts: which server route each call takes, and the demo workspace's organisation in this
 * browser - its seed, the moves and removals made on it, the busy/strained colours and the directive lifecycle.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  demo: false,
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
  getMembers: vi.fn(),
  getTasks: vi.fn(),
  getProjects: vi.fn(),
}));

vi.mock('./api', () => ({
  api: { get: mocks.get, post: mocks.post, patch: mocks.patch, put: mocks.put, delete: mocks.delete },
  isDemoMode: () => mocks.demo,
  // The server's envelope, { data: … }, as the real helper unwraps it.
  unwrapApiResponse: (body: { data?: unknown }) => (body && typeof body === 'object' && 'data' in body ? body.data : body),
}));
vi.mock('./people.service', () => ({ peopleService: { getMembers: mocks.getMembers } }));
vi.mock('./operations.service', () => ({
  operationsService: { getTasks: mocks.getTasks, getProjects: mocks.getProjects },
}));

const load = async () => (await import('./org.service')).orgService;

const members = ['u1', 'u2', 'u3', 'u4', 'u5'].map((id, index) => ({
  id,
  firstName: `Person${index + 1}`,
  lastName: '',
  email: `${id}@example.com`,
  role: 'user',
  isActive: true,
}));

// A week far beyond anybody's capacity, so its owner counts as over-loaded and late.
const overload = (assigneeId: string) =>
  Array.from({ length: 12 }, (_, index) => ({
    id: `${assigneeId}-t${index}`,
    title: 'Heavy',
    status: 'todo',
    assigneeId,
    projectId: 'p1',
    dueDate: '2020-01-01',
    estimatedHours: 8,
    actualHours: 0,
  }));

describe('orgService', () => {
  beforeEach(() => {
    vi.resetModules();
    Object.values(mocks).forEach((mock) => typeof mock === 'function' && mock.mockReset());
    localStorage.clear();
    mocks.demo = false;
    mocks.getMembers.mockResolvedValue(members);
    mocks.getTasks.mockResolvedValue([]);
    mocks.getProjects.mockResolvedValue([{ id: 'p1', name: 'Line 2 layout', status: 'active', dueDate: '2027-01-31' }]);
  });

  describe('against the API', () => {
    it('reads and changes the organisation through the server routes, unwrapping the envelope', async () => {
      const service = await load();
      mocks.get.mockResolvedValue({ data: { data: { today: '2026-12-10' } } });
      mocks.post.mockResolvedValue({ data: { id: 'x' } });
      mocks.patch.mockResolvedValue({ data: { id: 'x' } });
      mocks.put.mockResolvedValue({ data: { id: 'x' } });
      mocks.delete.mockResolvedValue({ data: { id: 'x' } });

      await expect(service.map()).resolves.toEqual({ today: '2026-12-10' });
      expect(mocks.get).toHaveBeenLastCalledWith('/org/map');

      await service.history('u1');
      expect(mocks.get).toHaveBeenLastCalledWith('/people/u1/history');
      await service.addBranch('Plant');
      expect(mocks.post).toHaveBeenLastCalledWith('/org/branches', { name: 'Plant' });
      await service.placeDepartment('d1', 'b1');
      expect(mocks.patch).toHaveBeenLastCalledWith('/org/departments/d1', { branchId: 'b1' });
      await service.removeTeam('t1');
      expect(mocks.delete).toHaveBeenLastCalledWith('/org/teams/t1');
      await service.movePerson('u1', { teamId: 't1' });
      expect(mocks.patch).toHaveBeenLastCalledWith('/org/people/u1', { teamId: 't1' });
      await service.setShowAge(true);
      expect(mocks.put).toHaveBeenLastCalledWith('/org/settings', { showAge: true });
      await service.linkProject('dir1', 'p1', true);
      expect(mocks.put).toHaveBeenLastCalledWith('/directives/dir1/projects/p1', { linked: true });
      await service.proposeMoves([{ userId: 'u1', departmentId: 'd1', teamId: null }], 'Reorganise');
      expect(mocks.post).toHaveBeenLastCalledWith('/requests', {
        type: 'org_change',
        moves: [{ userId: 'u1', departmentId: 'd1', teamId: null }],
        reason: 'Reorganise',
      });
      await service.averageFeeling('2026-12-07');
      expect(mocks.get).toHaveBeenLastCalledWith('/checkins/feeling', { params: { week: '2026-12-07' } });
    });
  });

  describe('in the demo workspace', () => {
    beforeEach(() => {
      mocks.demo = true;
    });

    it('seeds two branches and four departments with the members spread across them, and keeps it', async () => {
      const map = await (await load()).map();

      expect(map.tree.branches.map((branch) => branch.name)).toEqual(['Head office', 'Plant']);
      const departments = map.tree.branches.flatMap((branch) => branch.departments.map((department) => department.name));
      expect(departments).toEqual(['IT', 'Office', 'Marketing', 'Production']);
      expect(map.cards).toHaveLength(5);
      expect(map.tree.counts.people).toBe(5);
      expect(map.tree.noDepartment).toEqual([]);
      // The first two members manage the departments they are seated in.
      expect(map.cards.find((card) => card.userId === 'u1')).toMatchObject({ department: { name: 'IT' }, isManager: true });
      expect(map.cards.find((card) => card.userId === 'u2')).toMatchObject({ department: { name: 'Office' }, isManager: true });
      expect(map.cards.find((card) => card.userId === 'u3')?.isManager).toBe(false);
      expect(localStorage.getItem('productivity-demo-org')).toBeTruthy();
    });

    it('moves a person into a team, and drops a removed team from everybody seated in it', async () => {
      const service = await load();

      let map = await service.movePerson('u3', { teamId: 'dt-web' });
      let card = map.cards.find((item) => item.userId === 'u3');
      expect(card?.department?.name).toBe('IT');
      expect(card?.team?.name).toBe('Web');

      map = await service.removeTeam('dt-web');
      card = map.cards.find((item) => item.userId === 'u3');
      expect(card?.team).toBeNull();
      expect(card?.department?.name).toBe('IT');

      map = await service.movePerson('u3', { departmentId: null });
      expect(map.tree.noDepartment).toContain('u3');
    });

    it('keeps the departments of a removed branch, as departments with no branch', async () => {
      const service = await load();
      await service.addBranch('  Warehouse  ');
      let map = await service.renameBranch('db-plant', 'Factory');
      expect(map.tree.branches.map((branch) => branch.name)).toEqual(['Head office', 'Factory', 'Warehouse']);

      map = await service.removeBranch('db-plant');

      expect(map.tree.branches.map((branch) => branch.name)).toEqual(['Head office', 'Warehouse']);
      expect(map.tree.unbranched.map((department) => department.name)).toEqual(['Production']);
    });

    it('colours a place strained when a third of its people are over-loaded or half are late', async () => {
      mocks.getTasks.mockResolvedValue(overload('u2'));

      const map = await (await load()).map();
      const card = map.cards.find((item) => item.userId === 'u2');
      // u2 is the one person in Office, so one over-loaded person is all of it.
      const office = map.tree.branches[0].departments.find((department) => department.id === card?.department?.id);

      expect(card?.workload?.pressure.level).toBe('over');
      expect(card?.workload?.pressure.score).toBe(5);
      expect(office?.status).toBe('strained');
      // u1 and u5 share IT and neither is behind.
      expect(map.tree.branches[0].departments.find((department) => department.name === 'IT')?.status).toBe('calm');
      expect(map.tree.projectTeams).toEqual([
        expect.objectContaining({ projectId: 'p1', name: 'Line 2 layout', people: ['u2'], endsOn: '2027-01-31' }),
      ]);
    });

    it('remembers a profile change on the person’s card', async () => {
      const card = await (await load()).updateProfile('u1', { employeeNumber: 'E-900', skills: [{ name: 'Welding', level: 3 }] });

      expect(card.employeeNumber).toBe('E-900');
      expect(card.skills).toEqual([{ name: 'Welding', level: 3 }]);
    });

    it('gives, accepts, links and finishes a directive, measuring it by its projects’ tasks', async () => {
      mocks.getTasks.mockResolvedValue([
        { id: 'a', projectId: 'p1', status: 'done' },
        { id: 'b', projectId: 'p1', status: 'todo' },
      ]);
      const service = await load();

      const given = await service.giveDirective({ title: '  Cut scrap by 10%  ', assigneeId: 'u2', dueDate: '2020-01-01' });
      expect(given).toMatchObject({ title: 'Cut scrap by 10%', status: 'sent', late: true });

      expect(await service.acceptDirective(given.id)).toMatchObject({ status: 'accepted' });

      const linked = await service.linkProject(given.id, 'p1', true);
      expect(linked.projects).toEqual([{ id: 'p1', name: 'Line 2 layout', status: 'active' }]);
      expect(linked.progress).toEqual({ projects: 1, total: 2, done: 1, percent: 50 });

      const finished = await service.finishDirective(given.id);
      expect(finished).toMatchObject({ status: 'done', late: false });

      const unlinked = await service.linkProject(given.id, 'p1', false);
      expect(unlinked.projectIds).toEqual([]);
      expect(await service.directives()).toHaveLength(1);
    });

    it('starts over from a fresh organisation when the stored copy is broken', async () => {
      localStorage.setItem('productivity-demo-org', '{not json');

      const map = await (await load()).map();

      expect(map.tree.branches).toHaveLength(2);
    });

    it('answers what the demo has no record of with empty values, not a server call', async () => {
      const service = await load();

      await expect(service.history('u1')).resolves.toMatchObject({ changes: 0 });
      await expect(service.directiveIndicators()).resolves.toEqual([]);
      await expect(service.averageFeeling('2026-12-07')).resolves.toEqual({ week: '2026-12-07', average: null });
      expect(mocks.get).not.toHaveBeenCalled();
    });
  });
});
