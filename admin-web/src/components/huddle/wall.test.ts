/** Unit test for wall.ts: what the meeting is asked to settle, the areas worst first, and the blockers by kind. */
import { describe, expect, it } from 'vitest';
import type { Blocker } from '../../services/blockers.service';
import type { FiveSLayoutPlan } from '../../types/fiveS.types';
import type { WorkTask } from '../../types/operations.types';
import { areasInOrder, blockersByKind, wallDecisions } from './wall';

const today = '2026-03-10';
const task = (id: string, over: Partial<WorkTask> = {}) => ({ id, title: id, status: 'todo', assigneeId: 'u1', updatedAt: '2026-03-10T01:00:00', ...over }) as WorkTask;
const ids = (tasks: WorkTask[], settled?: Set<string>) => wallDecisions(tasks, today, settled).map(({ task: { id }, act }) => `${id}:${act}`);

describe('wallDecisions', () => {
  it('asks for a person where nobody has pressing work, and for a day where it is late', () => {
    expect(
      ids([
        task('late', { dueDate: '2026-03-05' }),
        task('nobody', { assigneeId: undefined, dueDate: '2026-03-11' }),
        task('nobody-later', { assigneeId: undefined, dueDate: '2026-04-11' }),
        task('done', { status: 'done', dueDate: '2026-03-01' }),
        task('fine', { dueDate: '2026-03-12' }),
      ]),
    ).toEqual(['nobody:assign', 'late:due']);
  });

  it('asks for a day on a fix nobody has moved, and for somebody else on one due in a day or two', () => {
    const decisions = wallDecisions(
      [
        task('still', { sourceType: 'audit_run', updatedAt: '2026-03-04T01:00:00' }),
        task('close', { sourceType: 'audit_run', dueDate: '2026-03-11' }),
      ],
      today,
    );
    expect(decisions.map(({ task: { id }, act, idle, late }) => [id, act, idle, late])).toEqual([
      ['still', 'due', 6, null],
      ['close', 'person', undefined, -1],
    ]);
  });

  it('takes five at most, the longest late first, and still shows the one nobody has', () => {
    const late = Array.from({ length: 7 }, (_, index) => task(`late${index}`, { dueDate: `2026-03-0${index + 1}` }));
    const nobody = task('nobody', { assigneeId: undefined, dueDate: today });
    expect(ids([...late, nobody])).toEqual(['nobody:assign', 'late0:due', 'late1:due', 'late2:due', 'late3:due']);
    expect(ids([...late, nobody], new Set(['nobody', 'late0']))[0]).toBe('late1:due');
  });
});

it('orders the checked areas worst first, for one department or for everybody', () => {
  const plans = [
    { zones: [{ id: 'a', lastAuditScore: 90, departmentId: 'd1' }, { id: 'b', lastAuditScore: 60, departmentId: 'd2' }, { id: 'c', departmentId: 'd1' }] },
  ] as FiveSLayoutPlan[];
  expect(areasInOrder(plans, '').map((zone) => zone.id)).toEqual(['b', 'a']);
  expect(areasInOrder(plans, 'd1').map((zone) => zone.id)).toEqual(['a']);
});

it('groups what stands in the way by kind, the most first', () => {
  const blocker = (id: string, kind: Blocker['kind'], departmentId?: string): Blocker => ({ id, kind, place: id, departmentId, createdAt: '' });
  const blockers = [blocker('1', 'equipment', 'd1'), blocker('2', 'people', 'd2'), blocker('3', 'people')];
  expect(blockersByKind(blockers, '').map(({ kind, blockers: held }) => [kind, held.length])).toEqual([['people', 2], ['equipment', 1]]);
  expect(blockersByKind(blockers, 'd1').map(({ kind }) => kind)).toEqual(['equipment']);
});
