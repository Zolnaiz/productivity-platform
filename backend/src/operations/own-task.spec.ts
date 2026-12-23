/**
 * One's own list on My Day: what somebody writes down for themselves is theirs, carries no due date, can be taken
 * back, and counts neither towards their points nor their KPIs (TaskSource.SELF, task-records.ts createOwnTask).
 */
import { FindOperator } from 'typeorm';
import { ErrorCode } from '../shared/errors/api-error';
import { UserRole } from '../shared/constants';
import { hasPermission } from '../shared/roles';
import { givenWork, TaskSource } from './entities/task.entity';
import { TaskRecords } from './task-records';

const worker = { id: 'worker-1', role: 'user', organizationId: 'org-1' };

const setup = (found: Record<string, unknown> | null = null) => {
  const tasks = {
    findOne: jest.fn().mockResolvedValue(found),
    create: jest.fn((value) => value),
    save: jest.fn(async (value) => ({ id: 'task-1', ...value })),
    softRemove: jest.fn(),
  };
  const notify = jest.fn();
  const scope = {
    resolveOrganizationId: () => 'org-1',
    findOneScoped: jest.fn(async () => found),
  };
  const records = new TaskRecords({ tasks, notifications: { notify }, scope } as never);
  return { records, tasks, notify };
};

describe('a line on one’s own list', () => {
  it('is given to the person who wrote it, marked as their own, with no due date and no notice', async () => {
    const { records, tasks, notify } = setup();

    await records.createOwnTask('  Order the seals  ', worker);

    expect(tasks.save).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Order the seals', assigneeId: 'worker-1', reporterId: 'worker-1', sourceType: TaskSource.SELF }),
    );
    expect(tasks.save.mock.calls[0][0].dueDate).toBeUndefined();
    expect(notify).not.toHaveBeenCalled();
  });

  it('can be taken back by its author', async () => {
    const own = { id: 'task-1', assigneeId: 'worker-1', sourceType: TaskSource.SELF };
    const { records, tasks } = setup(own);

    await expect(records.removeOwnTask('task-1', worker)).resolves.toEqual({ id: 'task-1', deleted: true });
    expect(tasks.softRemove).toHaveBeenCalledWith(own);
  });

  it.each([
    ['work a manager gave them', { id: 'task-1', assigneeId: 'worker-1', sourceType: null }],
    ['somebody else’s own list', { id: 'task-1', assigneeId: 'worker-2', sourceType: TaskSource.SELF }],
  ])('refuses to drop %s, as if it were not there', async (_what, task) => {
    const { records, tasks } = setup(task);

    await expect(records.removeOwnTask('task-1', worker)).rejects.toMatchObject({
      response: { errorCode: ErrorCode.ResourceNotFound },
    });
    expect(tasks.softRemove).not.toHaveBeenCalled();
  });

  it('may be written by an operator, who still may not give work to others, and not by a viewer', () => {
    expect(hasPermission(UserRole.USER, 'tasks:create-own')).toBe(true);
    expect(hasPermission(UserRole.USER, 'tasks:create')).toBe(false);
    expect(hasPermission(UserRole.VIEWER, 'tasks:create-own')).toBe(false);
  });

  it('is left out of what points and personal KPIs count, while hand-typed work (no source) stays in', () => {
    const where = givenWork();
    expect(where.type).toBe('or');
    const [none, notOwn] = where.value as unknown as FindOperator<unknown>[];
    expect(none.type).toBe('isNull');
    expect([notOwn.type, notOwn.value]).toEqual(['not', TaskSource.SELF]);
  });
});
