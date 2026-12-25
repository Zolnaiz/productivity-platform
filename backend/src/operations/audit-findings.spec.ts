/** Unit test for audit-findings.ts, and for where a check's findings go (audit-records.ts). */
import { findingLines, linesToAdd } from './audit-findings';
import { AuditRecords } from './audit-records';
import { scoreFromAnswers } from './audit-score';

const questions = [
  { id: 'q1', text: 'Tools in place', type: 'score' as const, maxScore: 5 },
  { id: 'q2', text: 'Aisles clear', type: 'yes_no' as const },
  { id: 'q3', text: 'Notes', type: 'text' as const },
];

describe('what a check found', () => {
  it('names each question that fell short, with what was missing and its mark', () => {
    const answers = [
      { questionId: 'q1', value: 2, note: ' 3 tools gone ' },
      { questionId: 'q2', value: false },
      { questionId: 'q3', value: 'dusty' },
    ];
    expect(findingLines(questions, answers)).toEqual(['Tools in place: 3 tools gone (2/5)', 'Aisles clear']);
    expect(findingLines(questions, [{ questionId: 'q1', value: 5 }, { questionId: 'q2', value: true }])).toEqual([]);
  });

  it('leaves out of the findings and the score what does not apply to the area', () => {
    const answers = [
      { questionId: 'q1', value: 4 },
      { questionId: 'q2', value: '', notApplicable: true },
    ];
    expect(findingLines(questions, answers)).toEqual(['Tools in place (4/5)']);
    expect(scoreFromAnswers(questions, answers)).toBe(80);
  });

  it('cuts the words to what a line holds and keeps the mark', () => {
    const [line] = findingLines(questions, [{ questionId: 'q1', value: 1, note: 'x'.repeat(400) }, { questionId: 'q2', value: true }]);
    expect(line).toHaveLength(300);
    expect(line.endsWith(' (1/5)')).toBe(true);
  });

  it('does not list a fault twice while it stands open, and does once it was ticked off', () => {
    expect(linesToAdd(['a', 'b', 'c'], [{ text: 'a' }, { text: 'b', doneAt: new Date() }])).toEqual(['b', 'c']);
  });
});

describe('where the findings go', () => {
  const openRun = '11111111-1111-4111-8111-111111111111';
  const user = { id: 'u1', organizationId: 'org-1', role: 'user' };
  const payload = { templateId: 't1', zoneId: 'zone-a', status: 'submitted', answers: [{ questionId: 'q1', value: 1 }, { questionId: 'q2', value: true }] };

  const records = (openTasks: Array<Record<string, unknown>>) => {
    const deps = {
      auditTemplates: { findOne: jest.fn(async () => ({ id: 't1', questions })) },
      auditRuns: {
        create: (row: object) => row,
        save: jest.fn(async (row: object) => ({ id: 'run-1', createdAt: new Date(), ...row })),
        find: jest.fn(async () => [{ id: openRun, zoneId: 'zone-a' }]),
        findOne: jest.fn(async () => null as unknown),
      },
      tasks: { find: jest.fn(async () => openTasks) },
      checklist: { find: jest.fn(async () => [{ text: 'old', position: 4 }]), create: (row: object) => row, save: jest.fn(async (rows: unknown) => rows) },
      users: { findOne: jest.fn(async () => ({ firstName: 'Bat', lastName: 'Dorj' })) },
      scope: { organizationWhere: () => ({ organizationId: 'org-1' }), resolveOrganizationId: () => 'org-1' },
      fiveS: { layoutHolding: jest.fn(async () => null) },
      raiseTask: jest.fn(async () => ({ id: 'new-task' })),
    };
    return { deps, records: new AuditRecords(deps as never) };
  };
  const openFix = { id: 'fix-1', sourceId: openRun, assigneeId: 'u9', dueDate: '2026-12-26' };

  it('adds them to the fix already open for the area whoever holds it', async () => {
    const { deps, records: audits } = records([openFix]);
    await audits.createAuditRun(payload, user);

    expect(deps.raiseTask).not.toHaveBeenCalled();
    expect(deps.checklist.save).toHaveBeenCalledWith([expect.objectContaining({ taskId: 'fix-1', text: 'Tools in place (1/5)', position: 5, createdBy: 'u1' })]);
  });

  it('raises a task that lists them when none is open', async () => {
    const { deps, records: audits } = records([]);
    await audits.createAuditRun(payload, user);

    expect(deps.raiseTask).toHaveBeenCalledTimes(1);
    expect(deps.checklist.save).toHaveBeenCalledWith([expect.objectContaining({ taskId: 'new-task' })]);
  });

  it('takes a question that does not apply as answered, but not a walk where none does', async () => {
    const { deps, records: audits } = records([]);
    const aside = (questionId: string) => ({ questionId, value: '', notApplicable: true });
    await audits.createAuditRun({ ...payload, answers: [{ questionId: 'q1', value: 5 }, aside('q2')] }, user);
    expect(deps.auditRuns.save.mock.calls[0][0]).toMatchObject({ score: 100 });

    await expect(audits.createAuditRun({ ...payload, answers: [aside('q1'), aside('q2')] }, user)).rejects.toMatchObject({ status: 400 });
    expect(deps.auditRuns.save).toHaveBeenCalledTimes(1);
  });

  it('refuses an id that is in use rather than write over that check', async () => {
    const { deps, records: audits } = records([]);
    deps.auditRuns.findOne.mockResolvedValue({ id: openRun });
    await expect(audits.createAuditRun({ ...payload, id: openRun }, user)).rejects.toMatchObject({ status: 409 });
    expect(deps.auditRuns.save).not.toHaveBeenCalled();
  });

  it('says who is putting the area right and by when', async () => {
    expect(await records([openFix]).records.openFixOf('zone-a', user)).toEqual({ open: true, assignee: 'Bat Dorj', dueDate: '2026-12-26' });
    expect(await records([]).records.openFixOf('zone-a', user)).toEqual({ open: false });
  });
});
