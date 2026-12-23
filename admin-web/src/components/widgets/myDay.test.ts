// The rules of "my day" and of what the day's log starts with (myDay.ts).
import { describe, expect, it } from 'vitest';
import { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';
import { TimeEntry, WorkLog, WorkTask } from '../../types/operations.types';
import { groupMyDay, hoursBetween, logLinesFor } from './myDay';

const today = '2026-12-23';
const task = (id: string, fields: Partial<WorkTask> = {}): WorkTask => ({ id, title: id, status: 'todo', priority: 'medium', assigneeId: 'me', ...fields });
const zone = (id: string, fields: Partial<FiveSZone> = {}) => ({ id, code: id.toUpperCase(), name: id, auditFrequency: 'daily', ...fields }) as FiveSZone;
const plan = (...zones: FiveSZone[]) => [{ id: 'plan-1', zones } as FiveSLayoutPlan];
const keysOf = (tasks: WorkTask[], plans: FiveSLayoutPlan[] = []) =>
  Object.fromEntries(groupMyDay(tasks, plans, 'me', today).map((group) => [group.key, group.lines.map((line) => line.key)]));

describe('my day', () => {
  it('puts each open task of mine under one heading, the longest late first', () => {
    expect(
      keysOf([
        task('late', { dueDate: '2026-12-20' }),
        task('later', { dueDate: '2026-10-21' }),
        task('today', { dueDate: '2026-12-23T00:00:00.000Z' }),
        task('soon', { dueDate: '2026-12-30' }),
        task('started', { status: 'in_progress', dueDate: '2027-02-01' }),
        task('undated'),
        task('far', { dueDate: '2027-02-01' }),
        task('promised to nobody', { status: 'backlog', dueDate: '2026-12-01' }),
        task('done', { status: 'done', dueDate: '2026-12-20' }),
        task('somebody else’s', { assigneeId: 'you', dueDate: '2026-12-20' }),
      ]),
    ).toEqual({ late: ['later', 'late'], today: ['today'], upcoming: ['soon'], underWay: ['started'], noDate: ['undated'] });
  });

  it('keeps a line I put on my own list under today until it is done', () => {
    expect(keysOf([task('mine', { sourceType: 'self' })])).toEqual({ today: ['mine'] });
  });

  it('shows a 5S check as a check of its area, whichever layer raised it, and not twice', () => {
    const plans = plan(zone('a1-t2', { ownerId: 'me' }), zone('a2', { ownerId: 'me' }), zone('a3', { ownerId: 'me', lastAuditAt: today }));
    const groups = groupMyDay([task('raised', { sourceId: 'due-a1-t2-t1', dueDate: today })], plans, 'me', today);

    expect(groups).toHaveLength(1);
    // a1-t2 through its task, a2 because its check is due; a3 was checked today.
    expect(groups[0].lines.map((line) => [line.kind, line.kind === 'check' && line.area.zone.id])).toEqual([
      ['check', 'a1-t2'],
      ['check', 'a2'],
    ]);
  });

  it('counts an area of mine as late from the day its check was due', () => {
    expect(keysOf([], plan(zone('a1', { ownerId: 'me', lastAuditAt: '2026-12-20' })))).toEqual({ late: ['area-a1'] });
    expect(keysOf([], plan(zone('a1', { ownerId: 'you', lastAuditAt: '2026-12-20' })))).toEqual({});
  });
});

describe('the day’s log', () => {
  const entry = (fields: Partial<TimeEntry>) => ({ id: 'e', userId: 'me', workDate: today, hours: 1, ...fields }) as TimeEntry;
  const log = (fields: Partial<WorkLog>) => ({ id: 'l', userId: 'me', logDate: today, summary: '', hours: 1, ...fields }) as WorkLog;
  const finished = { status: 'done' as const, completedAt: '2026-12-23T04:00:00.000Z' };

  it('offers what I finished today and have not written up', () => {
    const tasks = [
      task('new', { ...finished, actualHours: 3 }),
      task('written', finished),
      task('yesterday', { status: 'done', completedAt: '2026-12-22T04:00:00.000Z' }),
      // Finished before the day was stamped: not known to be today's.
      task('undated', { status: 'done' }),
    ];
    expect(logLinesFor(tasks, [log({ taskId: 'written' })], [], 'me', today).map((line) => [line.task.id, line.hours])).toEqual([['new', 3]]);
  });

  it('starts a task’s hours from what is on it and not yet logged, or from the plan', () => {
    const lines = logLinesFor(
      [task('part logged', { ...finished, actualHours: 5 }), task('planned', { ...finished, estimatedHours: 2 }), task('unknown', finished)],
      [],
      [entry({ taskId: 'part logged', workDate: '2026-12-22', hours: 3.5 })],
      'me',
      today,
    );
    expect(lines.map((line) => line.hours)).toEqual([1.5, 2, 0]);
  });

  it('counts a log and its clock entry once, and a log without one by itself', () => {
    const logs = [log({ id: 'l1', hours: 4 }), log({ id: 'l2', hours: 2 }), log({ id: 'l3', userId: 'you', hours: 9 })];
    expect(hoursBetween(logs, [entry({ workLogId: 'l1', hours: 4 }), entry({ workDate: '2026-12-20', hours: 8 })], 'me', '2026-12-21', today)).toBe(6);
  });
});
