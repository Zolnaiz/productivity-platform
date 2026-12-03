/** Unit tests for five-s-rooms.ts: zones added up per room and per square metre of its floor. */
import { openTags, perHundred, roomsOf, zoneFloor } from './five-s-rooms';

const crib = { key: 'a+b+c+d', name: 'Tool crib', areaSquareMetres: 40 };
const hall = { key: 'e+f+g+h', name: 'Assembly hall', areaSquareMetres: 2000 };

describe('5S per room', () => {
  it('measures a zone from its drawn size and the plan scale', () => {
    // 200 × 100 units at 1/20 m a unit: 10 m × 5 m.
    expect(zoneFloor({ id: 'z', width: 200, height: 100 }, 1 / 20)).toBeCloseTo(50);
    // No scale saved: the editor's default, one 24-unit grid square a metre (200/24 × 100/24 m).
    expect(zoneFloor({ id: 'z', width: 200, height: 100 }, null)).toBeCloseTo(34.72, 2);
  });

  it('counts open tags from the list, or from the old count when there is no list', () => {
    expect(openTags({ id: 'z', redTags: [{ status: 'open' }, { status: 'review' }, { status: 'closed' }] })).toBe(2);
    expect(openTags({ id: 'z', redTagCount: 3 })).toBe(3);
    expect(perHundred(10, 40)).toBe(25);
    expect(perHundred(1, 0)).toBeNull();
  });

  it('ranks the same number of tags in a small room above a large one', () => {
    const tags = (count: number) => Array.from({ length: count }, () => ({ status: 'open' }));
    const { rooms, unplaced } = roomsOf([
      {
        id: 'plan-1',
        site: 'Plant',
        metresPerUnit: 1 / 20,
        zones: [
          { id: 'z1', width: 2000, height: 1000, room: hall, redTags: tags(10), lastAuditScore: 90 },
          { id: 'z2', width: 100, height: 100, room: crib, redTags: tags(10), lastAuditScore: 40 },
          { id: 'z3', width: 100, height: 100 }, // in no room
        ],
      },
    ]);

    expect(unplaced).toBe(1);
    expect(rooms.map((room) => room.name)).toEqual(['Tool crib', 'Assembly hall']);
    expect(rooms[0]).toMatchObject({ openRedTags: 10, tagsPerHundred: 25, site: 'Plant', layoutId: 'plan-1' });
    expect(rooms[1].tagsPerHundred).toBe(0.5);
    // The hall zone covers 100 × 50 m = 5 000 m², more than the room: the share stops at the whole floor.
    expect(rooms[1].auditedShare).toBe(1);
  });

  it('weights scores by the floor each zone covers, beside the plain average', () => {
    const { rooms } = roomsOf([
      {
        id: 'plan-1',
        metresPerUnit: 1 / 20,
        zones: [
          // 30 × 10 m scoring 90, and a 5 × 2 m corner scoring 30, in a 400 m² room.
          { id: 'big', width: 600, height: 200, room: { ...hall, areaSquareMetres: 400 }, lastAuditScore: 90 },
          { id: 'small', width: 100, height: 40, room: { ...hall, areaSquareMetres: 400 }, lastAuditScore: 30 },
          { id: 'never', width: 100, height: 100, room: { ...hall, areaSquareMetres: 400 } },
        ],
      },
    ]);

    const [room] = rooms;
    expect(room.zones).toBe(3);
    expect(room.averageScore).toBe(60);
    expect(room.floorWeightedScore).toBe(88.1); // (90·300 + 30·10) / 310
    expect(room.auditedShare).toBe(0.78); // 310 of 400 m²
  });

  it('gives no score for a room nobody has audited, and ignores a malformed room', () => {
    const { rooms, unplaced } = roomsOf([
      {
        id: 'plan-1',
        zones: [
          { id: 'z1', width: 20, height: 20, room: crib },
          { id: 'z2', width: 20, height: 20, room: { key: '', areaSquareMetres: 10 } },
        ],
      },
    ]);
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({ averageScore: null, floorWeightedScore: null, auditedShare: 0 });
    expect(unplaced).toBe(1);
  });
});
