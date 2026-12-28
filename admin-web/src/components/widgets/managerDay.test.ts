// What a manager's home page counts and asks (managerDay.ts).
import { describe, expect, it } from 'vitest';
import { ApprovalRequest } from '../../services/requests.service';
import { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';
import { Idea } from '../../types/idea.types';
import { WorkTask } from '../../types/operations.types';
import { decisionsFor, managerFigures } from './managerDay';

const today = '2026-12-23';
const task = (id: string, fields: Partial<WorkTask> = {}): WorkTask => ({ id, title: id, status: 'todo', priority: 'medium', assigneeId: 'a', ...fields });
const late = (id: string, assigneeId?: string) => task(id, { assigneeId, dueDate: '2026-12-01' });
const request = (id: string, submittedAt: string) => ({ id, type: 'skill', status: 'submitted', subject: id, submittedAt }) as ApprovalRequest;

describe('a manager’s figures', () => {
  it('counts each thing with the one line that says where to look', () => {
    const zones = [
      { id: 'z1', code: 'A05', lastAuditScore: 66 },
      { id: 'z2', code: 'A02', lastAuditScore: 82 },
      { id: 'z3', code: 'A01', lastAuditScore: 85 },
      { id: 'z4', code: 'A09' },
    ] as FiveSZone[];
    const figures = managerFigures(
      {
        tasks: [
          ...['1', '2', '3'].map((id) => late(id, 'a')),
          ...['4', '5'].map((id) => late(id, 'b')),
          late('6', 'c'),
          late('7', 'd'),
          task('free', { assigneeId: undefined, dueDate: '2026-12-27' }),
          task('free later', { assigneeId: undefined }),
          task('some day', { assigneeId: undefined, status: 'backlog' }),
        ],
        plans: [{ id: 'p', zones } as FiveSLayoutPlan],
        requests: [request('new', '2026-12-23T01:00:00.000Z'), request('old', '2026-12-20T01:00:00.000Z')],
      },
      today,
    );

    expect(figures).toEqual({
      late: { count: 7, few: 6, people: 3 },
      below: { count: 2, codes: ['A05', 'A02'] },
      unassigned: { count: 2, soon: 1 },
      requests: { count: 2, longest: 3 },
    });
  });

  it('leaves a figure out while its records are not there', () => {
    expect(managerFigures({ tasks: [] }, today)).toEqual({ late: { count: 0, few: 0, people: 0 }, unassigned: { count: 0, soon: 0 } });
  });
});

describe('decisions', () => {
  const day = {
    tasks: [
      task('free 1', { assigneeId: undefined, dueDate: '2026-12-25' }),
      task('free 2', { assigneeId: undefined }),
      task('documents', { reviewStatus: 'submitted', submittedAt: '2026-12-22T01:00:00.000Z' }),
      task('my documents', { reviewStatus: 'submitted', assigneeId: 'me' }),
      task('stalled', { sourceType: 'audit_run', updatedAt: '2026-12-18T01:00:00.000Z' }),
      task('moving', { sourceType: 'audit_run', updatedAt: '2026-12-22T01:00:00.000Z' }),
    ],
    requests: [request('new', '2026-12-23T01:00:00.000Z'), request('old', '2026-12-20T01:00:00.000Z')],
    ideas: [
      { id: 'theirs', status: 'submitted', authorId: 'a' },
      { id: 'mine', status: 'submitted', authorId: 'me' },
    ] as Idea[],
  };

  it('takes one of each kind in turn, the most pressing first, and never one’s own', () => {
    expect(decisionsFor(day, 'me', today, true).map((decision) => decision.id)).toEqual([
      'task-free 1',
      'request-old',
      'review-documents',
      'idea-theirs',
      'stalled-stalled',
      'task-free 2',
      'request-new',
    ]);
  });

  it('lists work handed in once, whoever finished it but oneself, and does not call it stalled', () => {
    const tasks = [
      task('done by a', { status: 'review', sourceType: 'audit_run', updatedAt: '2026-12-18T01:00:00.000Z' }),
      task('with documents', { status: 'review', reviewStatus: 'submitted' }),
      task('mine', { status: 'review', assigneeId: 'me' }),
    ];
    expect(decisionsFor({ tasks }, 'me', today, true).map((decision) => decision.id)).toEqual(['review-with documents', 'handed-in-done by a']);
  });

  it('offers documents only to whoever may review them', () => {
    expect(decisionsFor(day, 'me', today, false).some((decision) => decision.kind === 'review')).toBe(false);
  });
});
