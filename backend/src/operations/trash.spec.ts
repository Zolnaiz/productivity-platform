/** Unit tests for trash.ts: what stays in the trash for 30 days and what a task waits for. */
import { daysLeft, inTrash, trashList } from './trash';

const now = new Date('2026-12-02T10:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

describe('trash', () => {
  it('keeps an item for 30 days and counts the days left', () => {
    expect(inTrash(daysAgo(0), now)).toBe(true);
    expect(inTrash(daysAgo(29.9), now)).toBe(true);
    expect(inTrash(daysAgo(30), now)).toBe(false);
    expect(inTrash(null, now)).toBe(false);
    expect(daysLeft(daysAgo(0), now)).toBe(29);
    expect(daysLeft(daysAgo(29.5), now)).toBe(0);
  });

  it('gives a database clock a moment ahead of the server no extra day', () => {
    expect(daysLeft(daysAgo(-0.0001), now)).toBe(29);
  });

  it('lists the latest deleted first, leaves out the expired, and holds a task back for its deleted project', () => {
    const list = trashList(
      [
        { id: 'p1', name: 'Racking', deletedAt: daysAgo(2) },
        { id: 'p2', name: 'Old', deletedAt: daysAgo(40) },
      ],
      [
        { id: 't1', title: 'Drill', projectId: 'p1', deletedAt: daysAgo(1) },
        { id: 't2', title: 'Paint', projectId: 'p3', deletedAt: daysAgo(3) },
        { id: 't3', title: 'Loose', projectId: null, deletedAt: daysAgo(31) },
      ],
      new Map([
        ['p1', 'Racking'],
        ['p3', 'Office'],
      ]),
      now,
    );
    expect(list.map((item) => [item.kind, item.name, item.waitsForProject])).toEqual([
      ['task', 'Drill', true],
      ['project', 'Racking', false],
      ['task', 'Paint', false],
    ]);
    expect(list[2]).toMatchObject({ projectName: 'Office', daysLeft: 26 });
  });
});
