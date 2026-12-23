/** Unit test for area-standing.ts: an area's last checks and its open fix, as the areas page draws them. */
import { CHECKS_SHOWN, CheckRow, standingOf } from './area-standing';

const check = (zoneId: string, score: number, day: number): CheckRow => ({
  id: `${zoneId}-${day}`,
  zoneId,
  score,
  createdAt: new Date(Date.UTC(2026, 11, day, 4)),
});

describe('how each area stands', () => {
  it('keeps the last twelve checks of each area, oldest first', () => {
    const newestFirst = Array.from({ length: 15 }, (_, index) => check('a', 60 + 15 - index, 15 - index));

    const [area] = standingOf(newestFirst, new Map());

    expect(area.checks).toHaveLength(CHECKS_SHOWN);
    expect(area.checks[0]).toEqual({ id: 'a-4', score: 64, on: '2026-12-04T04:00:00.000Z' });
    expect(area.checks[CHECKS_SHOWN - 1].score).toBe(75);
  });

  it('does not let a busy area crowd out a quiet one', () => {
    const rows = [...Array.from({ length: 20 }, (_, index) => check('a', 90, 20 - index)), check('b', 70, 1)];

    expect(standingOf(rows, new Map()).map(({ zoneId, checks }) => [zoneId, checks.length])).toEqual([
      ['a', CHECKS_SHOWN],
      ['b', 1],
    ]);
  });

  it('names the open fix, also for an area whose checks are all out of the window', () => {
    const areas = standingOf([check('a', 70, 1), check('b', 90, 1)], new Map([['a', { id: 'fix-a' }], ['c', { id: 'fix-c' }]]));

    expect(areas.map(({ zoneId, fixId }) => [zoneId, fixId])).toEqual([['a', 'fix-a'], ['b', undefined], ['c', 'fix-c']]);
  });
});
