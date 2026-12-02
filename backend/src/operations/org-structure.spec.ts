// The organisation map (org-structure.ts) and directives (directives.ts), one case per rule.
import {
  acceptRefusal,
  cleanDirective,
  directiveProgress,
  finishRefusal,
  isLate,
  linkRefusal,
} from './directives';
import { buildOrgTree, cleanName, PersonSignal, projectTeams, statusOf } from './org-structure';

describe('organisation map', () => {
  it('a place is calm, busy or strained from its people', () => {
    expect(statusOf({ people: 0, over: 0, busy: 0, late: 0 })).toBe('calm');
    expect(statusOf({ people: 6, over: 1, busy: 2, late: 0 })).toBe('busy');
    expect(statusOf({ people: 6, over: 2, busy: 0, late: 0 })).toBe('strained');
    expect(statusOf({ people: 4, over: 0, busy: 0, late: 2 })).toBe('strained');
  });

  it('builds branch → department → team → person, with the leftovers in their own buckets', () => {
    const signals = new Map<string, PersonSignal>([
      ['ann', { level: 'over', overdue: 1 }],
      ['bat', { level: 'free', overdue: 0 }],
    ]);
    const tree = buildOrgTree({
      branches: [{ id: 'hq', name: 'HQ' }],
      departments: [
        { id: 'it', name: 'IT', branchId: 'hq' },
        { id: 'mk', name: 'Market', branchId: 'gone' },
      ],
      teams: [{ id: 'web', name: 'Web', departmentId: 'it' }],
      people: [
        { userId: 'ann', departmentId: 'it', teamId: 'web' },
        { userId: 'bat', departmentId: 'it', teamId: 'old-team' },
        { userId: 'cer', departmentId: 'mk' },
        { userId: 'dor' },
      ],
      projects: [
        { id: 'p1', name: 'Website', status: 'active', dueDate: '2026-12-31' },
        { id: 'p2', name: 'Old', status: 'completed' },
      ],
      tasks: [
        { projectId: 'p1', assigneeId: 'ann', status: 'todo' },
        { projectId: 'p1', assigneeId: 'cer', status: 'in_progress' },
        { projectId: 'p1', assigneeId: 'bat', status: 'done' },
        { projectId: 'p2', assigneeId: 'dor', status: 'todo' },
      ],
      signals,
    });

    const [hq] = tree.branches;
    expect(hq).toMatchObject({ name: 'HQ', counts: { people: 2, over: 1, late: 1 }, status: 'strained' });
    expect(hq.departments[0].teams[0]).toMatchObject({ name: 'Web', people: ['ann'] });
    // A team from before a move does not hold the person.
    expect(hq.departments[0].noTeam).toEqual(['bat']);
    expect(tree.unbranched.map((d) => d.name)).toEqual(['Market']);
    expect(tree.noDepartment).toEqual(['dor']);
    // The project team is who has open work in an open project, and nothing of a finished one.
    expect(tree.projectTeams).toEqual([expect.objectContaining({ name: 'Website', people: ['ann', 'cer'], endsOn: '2026-12-31' })]);
    expect(tree.counts.people).toBe(4);
  });

  it('a project team leaves out people who are no longer members', () => {
    expect(projectTeams([{ id: 'p', name: 'P', status: 'active' }], [{ projectId: 'p', assigneeId: 'left', status: 'todo' }], new Set())).toEqual([]);
  });

  it('names are trimmed and short', () => {
    expect(cleanName('  Office ')).toBe('Office');
    expect(cleanName('')).toBeNull();
    expect(cleanName('x'.repeat(81))).toBeNull();
  });
});

describe('directives', () => {
  const sent = { createdBy: 'boss', assigneeId: 'mgr', status: 'sent', dueDate: '2026-12-01' };

  it('needs a title and somebody to receive it; the date is optional', () => {
    expect(cleanDirective({ title: 'Cut late work by half', assigneeId: 'mgr' })).toMatchObject({ dueDate: null });
    expect(cleanDirective({ title: 'no', assigneeId: 'mgr' })).toEqual({ invalid: 'title' });
    expect(cleanDirective({ title: 'Valid title' })).toEqual({ invalid: 'assigneeId' });
    expect(cleanDirective({ title: 'Valid title', assigneeId: 'm', dueDate: 'soon' })).toEqual({ invalid: 'dueDate' });
  });

  it('only the receiver accepts, once; then either side links projects and finishes it', () => {
    expect(acceptRefusal(sent, 'mgr')).toBeNull();
    expect(acceptRefusal(sent, 'boss')).toBe('not_yours');
    const accepted = { ...sent, status: 'accepted' };
    expect(acceptRefusal(accepted, 'mgr')).toBe('wrong_state');
    expect(linkRefusal(sent, 'mgr')).toBe('wrong_state');
    expect(linkRefusal(accepted, 'boss')).toBeNull();
    expect(linkRefusal(accepted, 'other')).toBe('not_yours');
    expect(finishRefusal({ ...sent, status: 'done' }, 'mgr')).toBe('wrong_state');
  });

  it('progress is finished steps across the linked projects', () => {
    const tasks = [
      { projectId: 'a', status: 'done' },
      { projectId: 'a', status: 'todo' },
      { projectId: 'b', status: 'done' },
      { projectId: 'x', status: 'done' },
    ];
    expect(directiveProgress(['a', 'b'], tasks)).toEqual({ projects: 2, total: 3, done: 2, percent: 67 });
    expect(directiveProgress([], tasks)).toEqual({ projects: 0, total: 0, done: 0, percent: 0 });
  });

  it('is late after its date unless done', () => {
    expect(isLate(sent, '2026-12-02')).toBe(true);
    expect(isLate({ ...sent, status: 'done' }, '2026-12-02')).toBe(false);
  });
});
