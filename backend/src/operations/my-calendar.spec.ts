// The personal calendar (my-calendar.ts): one list from tasks, directives, goals and pins.
import { myCalendar } from './my-calendar';

describe('my calendar', () => {
  it('merges everything dated in the range, by day, and marks late and done', () => {
    const items = myCalendar(
      {
        tasks: [
          { id: 't1', title: 'Weld frame', dueDate: '2026-11-26', status: 'todo' },
          { id: 't2', title: 'Paint', dueDate: '2026-11-28', status: 'done' },
          { id: 't3', title: 'No date', dueDate: null, status: 'todo' },
          { id: 't4', title: 'Too far', dueDate: '2027-01-01', status: 'todo' },
        ],
        directives: [{ id: 'd1', title: 'Halve late work', dueDate: '2026-11-28', status: 'accepted' }],
        goals: [{ id: 'g1', skill: 'Welding', dueDate: '2026-11-30', status: 'planned' }],
        pins: [
          { id: 'p1', title: 'Call supplier', remindOn: '2026-11-28', taskId: null },
          { id: 'p2', title: 'Became a task', remindOn: '2026-11-28', taskId: 't9' },
        ],
      },
      '2026-11-20',
      '2026-12-31',
      '2026-11-27',
    );
    expect(items.map((i) => [i.date, i.kind, i.title])).toEqual([
      ['2026-11-26', 'task', 'Weld frame'],
      ['2026-11-28', 'task', 'Paint'],
      ['2026-11-28', 'directive', 'Halve late work'],
      ['2026-11-28', 'pin', 'Call supplier'],
      ['2026-11-30', 'goal', 'Welding'],
    ]);
    expect(items[0]).toMatchObject({ late: true, done: false, path: '/tasks/t1' });
    expect(items[1]).toMatchObject({ late: false, done: true });
  });

  it('shows leave once, on its first day inside the period, until its last day, never late', () => {
    const items = myCalendar(
      { tasks: [], directives: [], goals: [], pins: [], leave: [{ id: 'l1', kind: 'vacation', startsOn: '2026-11-20', endsOn: '2026-12-02' }] },
      '2026-11-25',
      '2026-12-31',
      '2026-11-28',
    );
    expect(items).toEqual([
      { id: 'leave-l1', kind: 'leave', date: '2026-11-25', title: 'vacation', done: false, late: false, path: '/account', until: '2026-12-02' },
    ]);
  });

  it('adds work I gave to others, after my own, naming whom it went to', () => {
    const items = myCalendar(
      {
        tasks: [{ id: 't1', title: 'My own', dueDate: '2026-11-28', status: 'todo' }],
        assigned: [
          { id: 'a1', title: 'Check the press', dueDate: '2026-11-28', status: 'todo', assigneeId: 'bat' },
          { id: 'a2', title: 'Old order', dueDate: '2026-11-25', status: 'done', assigneeId: 'bat' },
          { id: 'a3', title: 'Nobody on it', dueDate: '2026-11-28', status: 'todo', assigneeId: null },
        ],
        directives: [],
        goals: [],
        pins: [],
      },
      '2026-11-20',
      '2026-12-31',
      '2026-11-27',
    );
    expect(items.map((i) => [i.date, i.kind, i.title])).toEqual([
      ['2026-11-25', 'assigned', 'Old order'],
      ['2026-11-28', 'task', 'My own'],
      ['2026-11-28', 'assigned', 'Check the press'],
    ]);
    expect(items[0]).toMatchObject({ done: true, late: false, path: '/tasks/a2', assigneeId: 'bat' });
  });

  it('adds my goals for the day, done or not, never late', () => {
    const items = myCalendar(
      {
        tasks: [],
        directives: [],
        goals: [],
        pins: [],
        dailyGoals: [
          { id: 'g1', title: 'Clear the inbox', date: '2026-11-26', completed: false },
          { id: 'g2', title: 'Call two suppliers', date: '2026-11-27', completed: true },
          { id: 'g3', title: 'Out of range', date: '2026-11-10', completed: false },
        ],
      },
      '2026-11-20',
      '2026-12-31',
      '2026-11-27',
    );
    expect(items).toEqual([
      { id: 'daily-g1', kind: 'daily', date: '2026-11-26', title: 'Clear the inbox', done: false, late: false, path: '/goals' },
      { id: 'daily-g2', kind: 'daily', date: '2026-11-27', title: 'Call two suppliers', done: true, late: false, path: '/goals' },
    ]);
  });

  it('passes a raised task\'s title key and params on, and none for a typed title', () => {
    const items = myCalendar(
      {
        tasks: [
          { id: 't1', title: '5S follow-up: A02', titleKey: 'raised.auditFollowUp', titleParams: { place: 'A02' }, dueDate: '2026-11-28', status: 'todo' },
          { id: 't2', title: 'Weld frame', titleKey: null, dueDate: '2026-11-28', status: 'todo' },
        ],
        assigned: [{ id: 'a1', title: '5S follow-up: A01', titleKey: 'raised.auditFollowUp', titleParams: { place: 'A01' }, dueDate: '2026-11-29', status: 'todo', assigneeId: 'bat' }],
        directives: [],
        goals: [],
        pins: [],
      },
      '2026-11-20',
      '2026-12-31',
      '2026-11-27',
    );
    expect(items.find((i) => i.id === 'task-t1')).toMatchObject({ titleKey: 'raised.auditFollowUp', titleParams: { place: 'A02' } });
    expect(items.find((i) => i.id === 'task-t2')).not.toHaveProperty('titleKey');
    expect(items.find((i) => i.id === 'assigned-a1')).toMatchObject({ titleKey: 'raised.auditFollowUp', assigneeId: 'bat' });
  });
});
