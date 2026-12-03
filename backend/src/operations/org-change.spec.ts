/** Unit tests for the map draft sent for approval (approvals.ts org_change): which moves are accepted. */
import { cleanMoves, DEFAULT_MATRIX, MAX_DRAFT_MOVES } from './approvals';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('map draft for approval', () => {
  it('keeps one move per person, the last one drafted, to a team or a department or nowhere', () => {
    expect(
      cleanMoves([
        { userId: id(1), teamId: id(9) },
        { userId: id(2), departmentId: id(8) },
        { userId: id(1), departmentId: null },
      ]),
    ).toEqual([
      // In the order each person's last move was drafted.
      { userId: id(2), departmentId: id(8), teamId: null },
      { userId: id(1), departmentId: null, teamId: null },
    ]);
  });

  it('refuses an empty draft, a person that is not an id, and too many moves', () => {
    expect(cleanMoves([])).toBeNull();
    expect(cleanMoves([{ userId: 'bold' }])).toBeNull();
    expect(cleanMoves({ userId: id(1) })).toBeNull();
    expect(cleanMoves(Array.from({ length: MAX_DRAFT_MOVES + 1 }, (_, n) => ({ userId: id(n + 1) })))).toBeNull();
  });

  it('is decided by an organisation administrator unless the organisation says otherwise', () => {
    expect(DEFAULT_MATRIX.org_change).toBe('organization_admin');
  });
});
