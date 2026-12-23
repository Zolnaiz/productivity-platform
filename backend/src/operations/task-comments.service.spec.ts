// Who may read, write and take back a remark on a task, and who is told (task-comments.service.ts).
import { ErrorCode } from '../shared/errors/api-error';
import { MAX_COMMENT_LENGTH, TaskCommentsService } from './task-comments.service';

const manager = { id: 'boss', organizationId: 'org', role: 'manager' };
const worker = { id: 'bat', organizationId: 'org', role: 'user' };
const task = { id: 't1', organizationId: 'org', title: 'Change the belt', assigneeId: 'bat', reporterId: 'boss' };

const setup = (given: Partial<typeof task> = {}) => {
  const rows: any[] = [{ id: 'c0', taskId: 't1', authorId: 'boss', text: 'By Friday, please' }];
  const comments = {
    find: jest.fn(async () => [...rows]),
    findOne: jest.fn(async ({ where }) => rows.find((row) => row.id === where.id) ?? null),
    create: jest.fn((row) => row),
    save: jest.fn(async (row) => {
      const saved = { id: `c${rows.length}`, ...row };
      rows.push(saved);
      return saved;
    }),
    softRemove: jest.fn(async (row) => rows.splice(rows.indexOf(row), 1)),
  };
  const tasks = {
    findOne: jest.fn(async ({ where }) => (where.id === 't1' && where.organizationId === 'org' ? { ...task, ...given } : null)),
  };
  const notify = jest.fn(async (_request: { userId: string; link?: string; body?: string }) => undefined);
  return { service: new TaskCommentsService(comments as any, tasks as any, { notify } as any), comments, notify };
};
const code = (promise: Promise<unknown>) => promise.then(() => 'no refusal', (error) => error.getResponse().errorCode);

describe('comments on a task', () => {
  it('keeps what was written and tells the other side, with a link to the task', async () => {
    const { service, notify } = setup();
    const after = await service.add('t1', '  The belt is not in stock ', worker);

    expect(after.map((row) => [row.authorId, row.text])).toEqual([
      ['boss', 'By Friday, please'],
      ['bat', 'The belt is not in stock'],
    ]);
    expect(notify.mock.calls.map(([request]) => [request.userId, request.link, request.body])).toEqual([
      ['boss', '/tasks/t1', 'The belt is not in stock'],
    ]);
  });

  it('tells the holder and the giver once each, and nobody about their own words', async () => {
    const other = setup();
    await other.service.add('t1', 'How is it going?', { ...manager, id: 'chief' });
    expect(other.notify.mock.calls.map(([request]) => request.userId)).toEqual(['bat', 'boss']);

    const own = setup({ reporterId: 'bat' });
    await own.service.add('t1', 'Note to self', worker);
    expect(own.notify).not.toHaveBeenCalled();
  });

  it('keeps the remark when the notice cannot be delivered', async () => {
    const { service, notify } = setup();
    notify.mockRejectedValue(new Error('mail down'));
    await expect(service.add('t1', 'Done by noon', worker)).resolves.toHaveLength(2);
  });

  it('refuses nothing written, too much, and a task the writer could not open', async () => {
    const { service, comments } = setup();
    expect(await code(service.add('t1', '   ', worker))).toBe(ErrorCode.ValidationFailed);
    expect(await code(service.add('t1', 'x'.repeat(MAX_COMMENT_LENGTH + 1), worker))).toBe(ErrorCode.ValidationFailed);
    expect(await code(service.add('t1', { text: 'x' }, worker))).toBe(ErrorCode.ValidationFailed);
    expect(await code(service.list('t1', { ...worker, id: 'saran' }))).toBe(ErrorCode.ResourceNotFound);
    expect(await code(service.list('t1', { ...manager, organizationId: 'elsewhere' }))).toBe(ErrorCode.ResourceNotFound);
    expect(comments.save).not.toHaveBeenCalled();
  });

  it('is taken back by its author, or by whoever may delete the task', async () => {
    const { service } = setup();
    expect(await code(service.remove('t1', 'c0', worker))).toBe(ErrorCode.AccessDenied);
    expect(await code(service.remove('t1', 'elsewhere', manager))).toBe(ErrorCode.ResourceNotFound);
    await service.add('t1', 'Not in stock', worker);
    await expect(service.remove('t1', 'c1', worker)).resolves.toHaveLength(1);
    await expect(service.remove('t1', 'c0', { ...manager, id: 'chief' })).resolves.toHaveLength(0);
  });
});
