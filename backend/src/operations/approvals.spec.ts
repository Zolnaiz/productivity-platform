// The approval matrix and requests (approvals.ts), one case per rule.
import {
  cancelRefusal,
  chainFor,
  cleanCommittee,
  cleanSkillRequest,
  committeeFor,
  committeeOutcome,
  crossesUnits,
  decisionRefusal,
  DEFAULT_MATRIX,
  DEFAULT_STEPS,
  followUp,
  isLastStep,
  matrixFrom,
  Organisation,
  resolveApprover,
  stepsFrom,
  Vote,
  voteRefusal,
} from './approvals';

const org = (away: string[] = []): Organisation => ({
  departments: [
    { id: 'it', managerId: 'itBoss' },
    { id: 'ops', managerId: 'opsBoss' },
    { id: 'lab', managerId: null },
  ],
  people: [
    { id: 'itBoss', departmentId: 'it' },
    { id: 'opsBoss', departmentId: 'ops' },
    { id: 'dev', departmentId: 'it' },
    { id: 'op', departmentId: 'ops' },
    { id: 'tech', departmentId: 'lab' },
    { id: 'owner' },
    { id: 'gone', isActive: false },
  ],
  admins: ['gone', 'owner'],
  away: new Set(away),
});

describe('approval matrix', () => {
  it('reads the organisation’s choices, keeping the default for anything unknown', () => {
    expect(matrixFrom(undefined)).toEqual(DEFAULT_MATRIX);
    expect(matrixFrom({ approvals: { skill: 'organization_admin', over_limit: 'nonsense' } })).toMatchObject({
      skill: 'organization_admin',
      over_limit: 'organization_admin',
      cross_unit_task: 'target_department_manager',
    });
  });

  it('finds the approver by the rule', () => {
    expect(resolveApprover('target_department_manager', { requesterId: 'itBoss', targetUserId: 'op' }, org())).toEqual({ approverId: 'opsBoss', substitute: false });
    expect(resolveApprover('own_department_manager', { requesterId: 'dev' }, org())).toEqual({ approverId: 'itBoss', substitute: false });
    expect(resolveApprover('organization_admin', { requesterId: 'dev' }, org())).toEqual({ approverId: 'owner', substitute: false });
  });

  it('passes over the requester, somebody away, or a department with no manager, to an active administrator', () => {
    expect(resolveApprover('own_department_manager', { requesterId: 'itBoss' }, org())).toEqual({ approverId: 'owner', substitute: true });
    expect(resolveApprover('own_department_manager', { requesterId: 'dev' }, org(['itBoss']))).toEqual({ approverId: 'owner', substitute: true });
    expect(resolveApprover('target_department_manager', { requesterId: 'itBoss', targetUserId: 'tech' }, org())).toEqual({ approverId: 'owner', substitute: true });
    // The owner cannot approve their own request, and the only other administrator is inactive.
    expect(resolveApprover('organization_admin', { requesterId: 'owner' }, org())).toBeNull();
  });
});

describe('work across departments', () => {
  it('needs a request only into another managed department', () => {
    expect(crossesUnits({ id: 'itBoss', isAdmin: false }, 'op', org())).toBe(true);
    expect(crossesUnits({ id: 'itBoss', isAdmin: false }, 'dev', org())).toBe(false);
    expect(crossesUnits({ id: 'itBoss', isAdmin: false }, 'tech', org())).toBe(false); // lab has no manager
    expect(crossesUnits({ id: 'itBoss', isAdmin: false }, 'owner', org())).toBe(false); // no department
    expect(crossesUnits({ id: 'itBoss', isAdmin: true }, 'op', org())).toBe(false);
    expect(crossesUnits({ id: 'itBoss', isAdmin: false }, 'itBoss', org())).toBe(false);
  });
});

describe('deciding', () => {
  const waiting = { requesterId: 'dev', approverId: 'itBoss', status: 'submitted' };

  it('only the approver decides, once, never their own; a return needs a reason', () => {
    expect(decisionRefusal(waiting, 'itBoss', 'approve')).toBeNull();
    expect(decisionRefusal(waiting, 'opsBoss', 'approve')).toBe('not_yours');
    expect(decisionRefusal({ ...waiting, approverId: 'dev' }, 'dev', 'approve')).toBe('self');
    expect(decisionRefusal({ ...waiting, status: 'approved' }, 'itBoss', 'approve')).toBe('wrong_state');
    expect(decisionRefusal(waiting, 'itBoss', 'return', 'no')).toBe('note_required');
    expect(decisionRefusal(waiting, 'itBoss', 'return', 'Not this month')).toBeNull();
  });

  it('only the requester cancels, while it waits', () => {
    expect(cancelRefusal(waiting, 'dev')).toBeNull();
    expect(cancelRefusal(waiting, 'itBoss')).toBe('not_yours');
    expect(cancelRefusal({ ...waiting, status: 'returned' }, 'dev')).toBe('wrong_state');
  });
});

describe('reminders and escalation', () => {
  const submittedAt = new Date('2026-11-20T09:00:00Z');
  const at = (days: number) => new Date(submittedAt.getTime() + days * 24 * 60 * 60 * 1000);
  const waiting = { requesterId: 'dev', approverId: 'itBoss', status: 'submitted', submittedAt };

  it('reminds after two days, once; moves up after four, once', () => {
    expect(followUp(waiting, at(1))).toBeNull();
    expect(followUp(waiting, at(2))).toBe('remind');
    expect(followUp({ ...waiting, remindedAt: at(2) }, at(3))).toBeNull();
    expect(followUp({ ...waiting, remindedAt: at(2) }, at(4))).toBe('escalate');
    expect(followUp({ ...waiting, remindedAt: at(2), escalatedAt: at(4) }, at(9))).toBeNull();
    expect(followUp({ ...waiting, status: 'approved' }, at(9))).toBeNull();
  });

  it('counts from the start of the current step for a request passed on', () => {
    expect(followUp({ ...waiting, stageStartedAt: at(5) }, at(6))).toBeNull();
    expect(followUp({ ...waiting, stageStartedAt: at(5) }, at(7))).toBe('remind');
  });
});

describe('earlier steps', () => {
  it('has none by default, and keeps only a known rule', () => {
    expect(stepsFrom(null)).toEqual(DEFAULT_STEPS);
    const steps = stepsFrom({ approvalSteps: { promotion: 'own_department_manager', skill: 'boss', job_grade: null } });
    expect(steps.promotion).toBe('own_department_manager');
    expect(steps.skill).toBeNull();
    expect(steps.job_grade).toBeNull();
  });

  it('puts the earlier step before the matrix’s approver', () => {
    const steps = stepsFrom({ approvalSteps: { promotion: 'own_department_manager' } });
    expect(chainFor('promotion', DEFAULT_MATRIX, steps)).toEqual(['own_department_manager', 'organization_admin']);
    expect(chainFor('skill', DEFAULT_MATRIX, steps)).toEqual(['own_department_manager']);
  });

  it('knows the last step, and treats a request from before chains as on its last', () => {
    expect(isLastStep({ chain: ['own_department_manager', 'organization_admin'], stage: 0 })).toBe(false);
    expect(isLastStep({ chain: ['own_department_manager', 'organization_admin'], stage: 1 })).toBe(true);
    expect(isLastStep({ chain: [], stage: 0 })).toBe(true);
    expect(isLastStep({})).toBe(true);
  });
});

it('a skill asked for has a name and a level 1-5', () => {
  expect(cleanSkillRequest({ name: ' Welding ', level: '4' })).toEqual({ name: 'Welding', level: 4 });
  expect(cleanSkillRequest({ name: 'Welding', level: 6 })).toBeNull();
  expect(cleanSkillRequest(null)).toBeNull();
});

describe('the committee', () => {
  const ids = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222', '33333333-3333-4333-8333-333333333333'];
  const vote = (userId: string, choice: 'approve' | 'return'): Vote => ({ userId, vote: choice, note: null, at: '2026-12-09T09:00:00Z' });

  it('can be an earlier step but never the matrix’s last approver', () => {
    expect(stepsFrom({ approvalSteps: { job_grade: 'committee' } }).job_grade).toBe('committee');
    expect(chainFor('job_grade', DEFAULT_MATRIX, stepsFrom({ approvalSteps: { job_grade: 'committee' } }))).toEqual(['committee', 'organization_admin']);
    expect(matrixFrom({ approvals: { job_grade: 'committee' } }).job_grade).toBe('organization_admin');
  });

  it('keeps members as ids, each once, at most nine', () => {
    expect(cleanCommittee([ids[0], ids[0], 'nobody', 7, ids[1]])).toEqual([ids[0], ids[1]]);
    expect(cleanCommittee(null)).toEqual([]);
    expect(cleanCommittee(Array.from({ length: 12 }, (_, i) => `${String(i).padStart(8, '0')}-1111-4111-8111-111111111111`))).toHaveLength(9);
  });

  it('leaves out the requester, anybody away and anybody gone', () => {
    expect(committeeFor(['itBoss', 'opsBoss', 'dev', 'gone', 'owner'], 'dev', org(['opsBoss']))).toEqual(['itBoss', 'owner']);
  });

  it('passes on a majority and returns once a majority can no longer be reached', () => {
    const three = ['a', 'b', 'c'];
    expect(committeeOutcome(three, [vote('a', 'approve')])).toBeNull();
    expect(committeeOutcome(three, [vote('a', 'approve'), vote('b', 'approve')])).toBe('approve');
    expect(committeeOutcome(three, [vote('a', 'return')])).toBeNull();
    expect(committeeOutcome(three, [vote('a', 'return'), vote('b', 'return')])).toBe('return');
    // Of four, three must approve: two returns already make that impossible.
    expect(committeeOutcome(['a', 'b', 'c', 'd'], [vote('a', 'approve'), vote('b', 'return'), vote('c', 'return')])).toBe('return');
    // A vote from somebody who is not a member counts for nothing.
    expect(committeeOutcome(three, [vote('a', 'approve'), vote('x', 'approve')])).toBeNull();
    expect(committeeOutcome(['a'], [vote('a', 'approve')])).toBe('approve');
  });

  it('lets each member vote once, never on their own request, and asks a return for its reason', () => {
    const request = { requesterId: 'dev', status: 'submitted', committee: ['a', 'b', 'c'], votes: [vote('a', 'approve')] };
    expect(voteRefusal(request, 'b', 'approve')).toBeNull();
    expect(voteRefusal(request, 'a', 'approve')).toBe('wrong_state');
    expect(voteRefusal(request, 'z', 'approve')).toBe('not_yours');
    expect(voteRefusal(request, 'dev', 'approve')).toBe('self');
    expect(voteRefusal(request, 'b', 'return', 'no')).toBe('note_required');
    expect(voteRefusal(request, 'b', 'return', 'The duties are those of G3')).toBeNull();
    expect(voteRefusal({ ...request, status: 'approved' }, 'b', 'approve')).toBe('wrong_state');
  });

  it('is reminded but never moved up to an administrator', () => {
    const submittedAt = new Date('2026-11-20T09:00:00Z');
    const waiting = { requesterId: 'dev', approverId: 'a', status: 'submitted', submittedAt, committee: ['a', 'b'] };
    expect(followUp(waiting, new Date('2026-11-22T09:00:00Z'))).toBe('remind');
    expect(followUp({ ...waiting, remindedAt: new Date('2026-11-22T09:00:00Z') }, new Date('2026-11-30T09:00:00Z'))).toBeNull();
  });
});
