/** Work moved to review reaches whoever gave it out (task-records.ts tellWhoAskedForIt). */
import { TaskRecords } from './task-records';

const worker = { id: 'worker-1', role: 'user', organizationId: 'org-1' };

/** Moves the worker's task to `status` and returns the notices it sent. */
const move = async (task: Record<string, unknown>, status: string) => {
  const held = { id: 'task-1', title: 'Tidy the shelves', assigneeId: 'worker-1', organizationId: 'org-1', ...task };
  const notify = jest.fn();
  const records = new TaskRecords({
    tasks: { save: jest.fn(async (value) => value) },
    notifications: { notify },
    scope: { findOneScoped: async () => held, assignWithoutOrganizationChange: Object.assign },
  } as never);
  await records.updateTask('task-1', { status } as never, worker);
  return notify.mock.calls.map(([notice]) => notice);
};

describe('work handed in', () => {
  it('tells the person who gave it out', async () => {
    expect(await move({ status: 'todo', reporterId: 'manager-1' }, 'review')).toEqual([
      expect.objectContaining({ userId: 'manager-1', titleKey: 'raised.handedIn', link: '/tasks/task-1' }),
    ]);
  });

  it.each([
    ['one gave it to oneself', { status: 'todo', reporterId: 'worker-1' }, 'review'],
    ['nobody gave it out', { status: 'todo', reporterId: null }, 'review'],
    ['it was already handed in', { status: 'review', reporterId: 'manager-1' }, 'review'],
    ['it is only started', { status: 'todo', reporterId: 'manager-1' }, 'in_progress'],
  ])('tells nobody when %s', async (_why, task, status) => {
    expect(await move(task, status)).toEqual([]);
  });
});
