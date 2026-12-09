/** Unit tests for positions.ts: a position's place in the structure, its seats, and extra positions. */
import { cleanPlace, extraRefusal, makesLoop, MAX_EXTRAS, positionTree, seats } from './positions';

const DEPT = '123e4567-e89b-12d3-a456-426614174000';

describe('positions', () => {
  it('cleans the structure fields, changing only what was sent and naming a wrong one', () => {
    expect(cleanPlace({})).toEqual({});
    expect(cleanPlace({ departmentId: DEPT, headcount: '3', reportsTo: ' Shift Lead ' })).toEqual({ departmentId: DEPT, headcount: 3, reportsTo: 'shift lead' });
    expect(cleanPlace({ departmentId: '', headcount: null, reportsTo: null })).toEqual({ departmentId: null, headcount: null, reportsTo: null });
    expect(cleanPlace({ departmentId: 'not-an-id' })).toEqual({ invalid: 'departmentId' });
    expect(cleanPlace({ headcount: 2.5 })).toEqual({ invalid: 'headcount' });
    expect(cleanPlace({ headcount: 1000 })).toEqual({ invalid: 'headcount' });
    expect(cleanPlace({ reportsTo: '   ' })).toEqual({ invalid: 'reportsTo' });
  });

  it('refuses a reports-to that would close a loop, directly or through others', () => {
    const rows = [
      { positionKey: 'director', reportsToKey: null },
      { positionKey: 'manager', reportsToKey: 'director' },
      { positionKey: 'lead', reportsToKey: 'manager' },
    ];
    expect(makesLoop(rows, 'lead', 'manager')).toBe(false);
    expect(makesLoop(rows, 'director', 'director')).toBe(true);
    expect(makesLoop(rows, 'director', 'lead')).toBe(true);
    expect(makesLoop(rows, 'manager', null)).toBe(false);
    expect(makesLoop(rows, 'lead', 'unknown')).toBe(false);
  });

  it('counts seats: open ones, none set, and more holders than seats', () => {
    expect(seats(3, 1)).toEqual({ headcount: 3, filled: 1, open: 2, over: false });
    expect(seats(null, 4)).toEqual({ headcount: null, filled: 4, open: null, over: false });
    expect(seats(2, 3)).toEqual({ headcount: 2, filled: 3, open: 0, over: true });
    expect(seats(0, 0)).toEqual({ headcount: 0, filled: 0, open: 0, over: false });
  });

  it('builds the tree by reports-to, keeps an orphan at the top and breaks an old loop', () => {
    const rows = [
      { position: 'Welder', positionKey: 'welder', reportsToKey: 'shift lead' },
      { position: 'Director', positionKey: 'director', reportsToKey: null },
      { position: 'Shift lead', positionKey: 'shift lead', reportsToKey: 'director' },
      { position: 'Analyst', positionKey: 'analyst', reportsToKey: 'removed' },
      { position: 'A', positionKey: 'a', reportsToKey: 'b' },
      { position: 'B', positionKey: 'b', reportsToKey: 'a' },
    ];
    const tree = positionTree(rows);
    const names = (nodes: typeof tree): unknown[] => nodes.map((node) => [node.row.position, names(node.children)]);
    expect(names(tree)).toEqual([
      ['Analyst', []],
      ['Director', [['Shift lead', [['Welder', []]]]]],
      ['A', [['B', []]]],
    ]);
  });

  it('lets a person take extra positions, but not their main one, not twice and not too many', () => {
    const person = { id: 'u1', position: 'Welder' };
    const extras = [
      { userId: 'u1', positionKey: '5s coordinator', endedAt: null },
      { userId: 'u1', positionKey: 'safety officer', endedAt: '2026-11-01' },
      { userId: 'u2', positionKey: 'first aider', endedAt: null },
    ];
    expect(extraRefusal(person, 'welder', extras)).toBe('main_position');
    expect(extraRefusal(person, '5s coordinator', extras)).toBe('already_held');
    expect(extraRefusal(person, 'safety officer', extras)).toBeNull();
    expect(extraRefusal(person, 'first aider', extras)).toBeNull();
    const full = Array.from({ length: MAX_EXTRAS }, (_, i) => ({ userId: 'u1', positionKey: `role ${i}`, endedAt: null }));
    expect(extraRefusal(person, 'one more', full)).toBe('too_many');
  });
});
