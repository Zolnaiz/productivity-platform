// "What if" on the map (simulate.ts): moves applied to a copy, colours worked out again.
import { describe, expect, it } from 'vitest';
import { OrgTree, PersonCard } from '../../services/org.service';
import { applyMoves } from './simulate';

const card = (userId: string, level: 'free' | 'busy' | 'over') =>
  ({ userId, workload: { capacity: 40, hours: 0, open: 0, overdue: 0, pressure: { score: 1, percent: 0, level, reasons: [] } } }) as unknown as PersonCard;
const calm = { counts: { people: 0, over: 0, busy: 0, late: 0 }, status: 'calm' as const };

const tree: OrgTree = {
  ...calm,
  branches: [
    {
      id: 'hq',
      name: 'HQ',
      ...calm,
      departments: [
        { id: 'it', name: 'IT', managerId: null, ...calm, teams: [{ id: 'web', name: 'Web', people: ['ann'], ...calm }], noTeam: [] },
        { id: 'ops', name: 'Ops', managerId: null, ...calm, teams: [], noTeam: ['bat', 'cer'] },
      ],
    },
  ],
  unbranched: [],
  noDepartment: [],
  projectTeams: [],
};

describe('what-if moves', () => {
  it('moves a person into a team and works out both floors again', () => {
    const cards = [card('ann', 'free'), card('bat', 'over'), card('cer', 'free')];
    const after = applyMoves(tree, cards, { bat: { teamId: 'web', departmentId: null } });
    const [it_, ops] = after.branches[0].departments;
    expect(it_.teams[0].people).toEqual(['ann', 'bat']);
    expect(it_.status).toBe('strained'); // 1 of 2 over
    expect(ops.noTeam).toEqual(['cer']);
    expect(ops.status).toBe('calm');
    expect(after.branches[0].counts.people).toBe(3);
  });

  it('a person with no department goes to the "no department" list; no moves changes nothing but colours', () => {
    const after = applyMoves(tree, [card('ann', 'free')], { ann: { teamId: null, departmentId: null } });
    expect(after.noDepartment).toEqual(['ann']);
    expect(after.branches[0].departments[0].teams[0].people).toEqual([]);
  });
});
