/** Unit test for sus.service.ts: the server routes for SUS rounds and answers, and the demo workspace's one round. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ demo: false, get: vi.fn(), post: vi.fn(), put: vi.fn() }));

vi.mock('./api', () => ({ get: mocks.get, post: mocks.post, put: mocks.put, isDemoMode: () => mocks.demo }));

const load = async () => (await import('./sus.service')).susService;

// Strongly agrees with every positive statement and disagrees with every negative one: the best score, 100.
const best = [5, 1, 5, 1, 5, 1, 5, 1, 5, 1];

describe('susService', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.get.mockReset();
    mocks.post.mockReset();
    mocks.put.mockReset();
    localStorage.clear();
    mocks.demo = false;
  });

  it('takes each call to its server route', async () => {
    const service = await load();

    await service.current();
    expect(mocks.get).toHaveBeenLastCalledWith('/sus/current');
    await service.answer('r1', best);
    expect(mocks.put).toHaveBeenLastCalledWith('/sus/rounds/r1/answers/mine', { answers: best });
    await service.rounds();
    expect(mocks.get).toHaveBeenLastCalledWith('/sus/rounds');
    await service.open('End of pilot');
    expect(mocks.post).toHaveBeenLastCalledWith('/sus/rounds', { title: 'End of pilot' });
    await service.close('r1');
    expect(mocks.post).toHaveBeenLastCalledWith('/sus/rounds/r1/close');
  });

  describe('in the demo workspace', () => {
    beforeEach(() => {
      mocks.demo = true;
    });

    it('scores one’s own answers and counts them with the colleagues’ in the results', async () => {
      const service = await load();
      expect((await service.current()).mine).toBeNull();
      const before = (await service.rounds())[0].summary.respondents;

      const mine = await service.answer('demo-sus-round', best);

      expect(mine.score).toBe(100);
      expect((await service.current()).mine?.answers).toEqual(best);
      expect((await service.rounds())[0].summary.respondents).toBe(before + 1);
      expect(mocks.put).not.toHaveBeenCalled();
    });

    it('opens a round under the title given, and keeps that title until it is closed', async () => {
      const service = await load();
      await service.answer('demo-sus-round', best);

      expect(await service.open('Spring check')).toMatchObject({ title: 'Spring check' });
      // A new round starts with nobody's answers.
      expect(await service.current()).toMatchObject({ round: { title: 'Spring check' }, mine: null });

      const closed = await service.close('demo-sus-round');
      expect(closed).toMatchObject({ title: 'Spring check', closedAt: expect.any(String) });
      expect(await service.current()).toEqual({ round: null, mine: null });
      expect((await service.rounds())[0]).toMatchObject({ title: 'Spring check', closedAt: closed.closedAt });
    });

    it('starts afresh when the stored round is broken', async () => {
      localStorage.setItem('productivity-demo-sus', '{not json');

      expect(await (await load()).current()).toMatchObject({ round: { title: 'End of pilot' }, mine: null });
    });
  });
});
