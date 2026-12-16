/** Unit test for productivity.service.ts: productivityService demo storage. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signInWithToken } from '../test/session';

const apiMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  del: vi.fn(),
}));

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api');
  return {
    ...actual,
    get: apiMocks.get,
    post: apiMocks.post,
    patch: apiMocks.patch,
    del: apiMocks.del,
  };
});

describe('productivityService demo storage', () => {
  beforeEach(() => {
    vi.resetModules();
    apiMocks.get.mockReset();
    apiMocks.post.mockReset();
    apiMocks.patch.mockReset();
    apiMocks.del.mockReset();
    localStorage.clear();
  });

  it('keeps notes on the server once signed in, moving this browser’s own notes up once', async () => {
    await signInWithToken();
    localStorage.setItem('productivity-demo-notes', JSON.stringify([{ id: 'local-1', title: 'Written offline', content: 'keep me', tag: 'work', createdAt: '2026-10-01' }]));
    apiMocks.post.mockResolvedValue({ id: 'server-1' });
    apiMocks.get.mockResolvedValue([{ id: 'server-1', title: 'Written offline', content: 'keep me', tag: 'work', createdAt: '2026-10-01T03:00:00Z' }]);
    const { productivityService } = await import('./productivity.service');

    const notes = await productivityService.getNotes();
    await productivityService.getNotes();

    expect(apiMocks.post).toHaveBeenCalledTimes(1);
    expect(apiMocks.post).toHaveBeenCalledWith('/notes', { title: 'Written offline', content: 'keep me', tag: 'work' });
    expect(notes).toEqual([{ id: 'server-1', title: 'Written offline', content: 'keep me', tag: 'work', createdAt: '2026-10-01' }]);
  });

  it('reads focus sessions and badges from the server when signed in, and saves sessions there', async () => {
    await signInWithToken();
    apiMocks.get.mockImplementation(async (url: string) =>
      url === '/badges'
        ? [{ id: 'firstWorkLog', earned: false, current: 0, target: 1 }]
        : [{ id: 'f1', title: 'Deep work', minutes: 25, date: '2026-10-22' }],
    );
    apiMocks.post.mockResolvedValue({ id: 'f2', title: 'Next', minutes: 50, date: '2026-10-22' });
    const { productivityService } = await import('./productivity.service');

    expect(await productivityService.getBadges()).toEqual([{ id: 'firstWorkLog', earned: false, current: 0, target: 1 }]);
    expect((await productivityService.getFocusSessions())[0].title).toBe('Deep work');
    await productivityService.createFocusSession({ title: 'Next', minutes: 50, date: '2026-10-22' });
    expect(apiMocks.post).toHaveBeenCalledWith('/focus-sessions', { title: 'Next', minutes: 50, date: '2026-10-22' });
  });

  it('creates and deletes notes through the API when signed in', async () => {
    await signInWithToken();
    apiMocks.post.mockResolvedValue({ id: 'n9', title: 'New', content: 'x', tag: '', createdAt: '2026-10-22T00:00:00Z' });
    const { productivityService } = await import('./productivity.service');

    const created = await productivityService.createNote({ title: 'New', content: 'x', tag: '', createdAt: '2026-10-22' });
    await productivityService.deleteNote('n9');

    expect(created.id).toBe('n9');
    expect(apiMocks.del).toHaveBeenCalledWith('/notes/n9');
  });

  it('recovers default notes when stored demo data is invalid JSON', async () => {
    localStorage.setItem('productivity-demo-notes', '{broken-json');
    const { productivityService } = await import('./productivity.service');

    const notes = await productivityService.getNotes();

    expect(notes.length).toBeGreaterThan(0);
    expect(notes[0]).toHaveProperty('title');
    expect(localStorage.getItem('productivity-demo-notes')).not.toBe('{broken-json');
  });

  it('recovers default goals when stored demo data is invalid JSON', async () => {
    localStorage.setItem('productivity-demo-goals', '{broken-json');
    const { productivityService } = await import('./productivity.service');

    const goals = await productivityService.getGoals();

    expect(goals.length).toBeGreaterThan(0);
    expect(goals[0]).toHaveProperty('completed');
    expect(apiMocks.get).not.toHaveBeenCalled();
    expect(localStorage.getItem('productivity-demo-goals')).not.toBe('{broken-json');
  });

  it('uses backend daily goals when a real token succeeds', async () => {
    await signInWithToken();
    apiMocks.get.mockResolvedValueOnce([
      {
        id: 'server-goal',
        title: 'Server goal',
        date: '2026-06-23',
        completed: false,
      },
    ]);
    const { productivityService } = await import('./productivity.service');

    const goals = await productivityService.getGoals();

    expect(apiMocks.get).toHaveBeenCalledWith('/daily-goals', undefined);
    expect(goals).toHaveLength(1);
    expect(goals[0].id).toBe('server-goal');
  });

  it('passes a date filter to the backend daily goals endpoint', async () => {
    await signInWithToken();
    apiMocks.get.mockResolvedValueOnce([]);
    const { productivityService } = await import('./productivity.service');

    await productivityService.getGoals('2026-06-23');

    expect(apiMocks.get).toHaveBeenCalledWith('/daily-goals', { date: '2026-06-23' });
  });

  it('strips client scope from real backend daily goal create payloads', async () => {
    await signInWithToken();
    apiMocks.post.mockResolvedValueOnce({
      id: 'server-goal',
      title: 'Server goal',
      date: '2026-06-23',
      completed: false,
    });
    const { productivityService } = await import('./productivity.service');

    await productivityService.createGoal({
      id: 'local-goal',
      organizationId: 'client-org',
      userId: 'client-user',
      title: 'Server goal',
      date: '2026-06-23',
      completed: false,
    } as any);

    expect(apiMocks.post).toHaveBeenCalledWith(
      '/daily-goals',
      expect.not.objectContaining({
        id: expect.anything(),
        organizationId: expect.anything(),
        userId: expect.anything(),
      }),
    );
  });

  it('updates real backend daily goals through the API', async () => {
    await signInWithToken();
    apiMocks.patch.mockResolvedValueOnce({
      id: 'server-goal',
      title: 'Server goal',
      date: '2026-06-23',
      completed: true,
    });
    const { productivityService } = await import('./productivity.service');

    const goal = await productivityService.updateGoal('server-goal', { completed: true });

    expect(apiMocks.patch).toHaveBeenCalledWith('/daily-goals/server-goal', { completed: true });
    expect(goal.completed).toBe(true);
  });

  it('leaves notes written in the demo workspace out of the next real account', async () => {
    localStorage.setItem('demoSession', 'true');
    const demo = (await import('./productivity.service')).productivityService;
    await demo.createNote({ title: 'Demo scribble', content: 'not mine', tag: 'work', createdAt: '2026-10-01' });
    localStorage.removeItem('demoSession');
    vi.resetModules();
    await signInWithToken();
    apiMocks.get.mockResolvedValue([]);
    const { productivityService } = await import('./productivity.service');

    await productivityService.getNotes();

    expect(apiMocks.post).not.toHaveBeenCalled();
  });

  it('dates a server note by the local day it was written on', async () => {
    await signInWithToken();
    localStorage.setItem('productivity-notes-moved-to-server', 'done');
    // 07:30 local: in Ulaanbaatar still the day before in UTC.
    const stamp = new Date(2026, 9, 1, 7, 30).toISOString();
    apiMocks.get.mockResolvedValue([{ id: 's1', title: 'Early', content: '', createdAt: stamp }]);
    const { productivityService } = await import('./productivity.service');

    const [note] = await productivityService.getNotes();

    expect(note.createdAt).toBe('2026-10-01');
  });
});
