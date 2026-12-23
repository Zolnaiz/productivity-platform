/** The rules of the task board (board.ts): what a filter shows, in what order, and where a task came from. */
import { describe, expect, it } from 'vitest';
import i18n from '../../i18n';
import { FiveSLayoutPlan } from '../../types/fiveS.types';
import { WorkTask } from '../../types/operations.types';
import {
  byFinished, bySoonest, dueWords, finishedThisWeek, inScope, isLate, isNewLine, openFirst, originOf, photoRecordOf, shownBy,
} from './board';

const t = i18n.getFixedT('en');
const today = '2026-12-23';
const task = (fields: Partial<WorkTask>) => ({ id: 't', title: 'Sweep', status: 'todo', priority: 'medium', ...fields }) as WorkTask;
const ids = (tasks: WorkTask[]) => tasks.map(({ id }) => id);
const plans = [
  { id: 'plan', zones: [{ id: 'z5', code: 'A05', name: 'Tool room', redTags: [{ id: 'tag-1' }] }] },
] as unknown as FiveSLayoutPlan[];

describe('what the board shows', () => {
  const tasks = [
    task({ id: 'mine', assigneeId: 'me', projectId: 'p1' }),
    task({ id: 'colleague', assigneeId: 'near' }),
    task({ id: 'stranger', assigneeId: 'far', projectId: 'p1' }),
    task({ id: 'nobody' }),
  ];
  const unit = new Set(['me', 'near']);
  const scoped = (who: string, projectId = '') => ids(inScope(tasks, { who, show: null, projectId }, 'me', unit));

  it('narrows to everybody, my department, me or one person, and to a project', () => {
    expect(scoped('everyone')).toHaveLength(4);
    expect(scoped('unit')).toEqual(['mine', 'colleague']);
    expect(scoped('mine')).toEqual(['mine']);
    expect(scoped('far')).toEqual(['stranger']);
    expect(scoped('everyone', 'p1')).toEqual(['mine', 'stranger']);
  });

  it('calls late only promised work whose day has passed', () => {
    expect(isLate(task({ dueDate: '2026-12-22' }), today)).toBe(true);
    expect(isLate(task({ dueDate: today }), today)).toBe(false);
    expect(isLate(task({}), today)).toBe(false);
    expect(isLate(task({ dueDate: '2026-12-22', status: 'done' }), today)).toBe(false);
    expect(isLate(task({ dueDate: '2026-12-22', status: 'backlog' }), today)).toBe(false);
  });

  it('counts finished work as neither late nor waiting for somebody', () => {
    const mixed = [task({ id: 'late', dueDate: '2026-12-01', assigneeId: 'me' }), task({ id: 'free' }), task({ id: 'over', status: 'done' })];
    expect(ids(shownBy(mixed, 'late', today))).toEqual(['late']);
    expect(ids(shownBy(mixed, 'unassigned', today))).toEqual(['free']);
    expect(shownBy(mixed, null, today)).toHaveLength(3);
  });

  it('puts the soonest first, the more important on the same day, undated last, finished after everything', () => {
    const tasks = [
      task({ id: 'undated', priority: 'high' }),
      task({ id: 'low', dueDate: today, priority: 'low' }),
      task({ id: 'high', dueDate: today, priority: 'high' }),
      task({ id: 'late', dueDate: '2026-12-01' }),
      task({ id: 'done', dueDate: '2026-11-01', status: 'done' }),
    ];
    expect(ids([...tasks].sort(bySoonest))).toEqual(['done', 'late', 'high', 'low', 'undated']);
    expect(ids([...tasks].sort(openFirst))).toEqual(['late', 'high', 'low', 'undated', 'done']);
  });

  it('counts what was finished in the last seven days, today included, newest first', () => {
    const done = (id: string, completedAt?: string) => task({ id, status: 'done', completedAt });
    const tasks = [done('week', '2026-12-17'), done('today', '2026-12-23'), done('before', '2026-12-16'), done('unknown')];
    expect(ids(finishedThisWeek(tasks, new Date(2026, 11, 23)))).toEqual(['week', 'today']);
    expect(ids([...tasks].sort(byFinished))).toEqual(['today', 'week', 'before', 'unknown']);
  });

  it('says the due day in words', () => {
    expect(dueWords(task({ dueDate: '2026-12-20' }), today, t)).toBe('3 days late');
    expect(dueWords(task({ dueDate: today }), today, t)).toBe('today');
    expect(dueWords(task({ dueDate: '2026-12-24' }), today, t)).toBe('tomorrow');
    expect(dueWords(task({}), today, t)).toBe('');
    // A finished task is not late, whenever it was due.
    expect(dueWords(task({ dueDate: '2026-12-20', status: 'done' }), today, t)).not.toMatch(/late/);
  });
});

describe('where a task came from', () => {
  const origin = (fields: Partial<WorkTask>) => originOf(task(fields), plans, today, t);

  it('names the check that raised a fix, and links to its area', () => {
    const raised = { sourceType: 'audit_run', sourceId: 'run', titleParams: { place: 'A05 - Tool room' } } as const;
    expect(origin({ ...raised, descriptionParams: { date: today, score: 66 } })).toEqual({ label: 'Today’s check, 66%', to: '/zone/plan/z5' });
    expect(origin({ ...raised, descriptionParams: { date: '2026-12-02', score: 66 } })?.label).toBe('Check on 12/2, 66%');
    // An area renamed since keeps the words and loses the link.
    expect(origin({ ...raised, titleParams: { place: 'A05 - Old name' }, descriptionParams: { date: today, score: 66 } })?.to).toBeUndefined();
  });

  it('knows a red tag, a check that is due, an idea and a walk, and has nothing to say of typed work', () => {
    expect(origin({ sourceType: 'five_s_red_tag', sourceId: 'tag-1' })).toEqual({ label: 'Red tag in A05 · Tool room', to: '/zone/plan/z5' });
    expect(origin({ sourceType: 'audit_run', sourceId: 'due-z5-t1' })).toEqual({ label: 'Check of A05 · Tool room', to: '/zone/plan/z5' });
    expect(origin({ sourceType: 'idea', sourceId: 'i1' })?.to).toBe('/ideas');
    expect(origin({ sourceType: 'gemba_walk', sourceId: 'g1' })?.to).toBe('/gemba');
    expect(origin({})).toBeNull();
    expect(origin({ sourceType: 'self' })).toBeNull();
  });

  it('gives a fix the pictures of the finding it puts right, and other work none', () => {
    expect(photoRecordOf(task({ sourceType: 'audit_run', sourceId: 'run' }))).toEqual({ ownerType: 'audit_run', ownerId: 'run' });
    expect(photoRecordOf(task({ sourceType: 'audit_run', sourceId: 'due-z5' }))).toBeNull();
    expect(photoRecordOf(task({ sourceType: 'gemba_walk', sourceId: 'g1' }))).toBeNull();
    expect(photoRecordOf(task({}))).toBeNull();
  });

  it('marks as new only an open line added today to an older fix', () => {
    const old = { createdAt: '2026-12-01' };
    expect(isNewLine({ doneAt: null, createdAt: today }, old, today)).toBe(true);
    expect(isNewLine({ doneAt: today, createdAt: today }, old, today)).toBe(false);
    expect(isNewLine({ doneAt: null, createdAt: '2026-12-01' }, old, today)).toBe(false);
    expect(isNewLine({ doneAt: null, createdAt: today }, { createdAt: today }, today)).toBe(false);
  });
});
