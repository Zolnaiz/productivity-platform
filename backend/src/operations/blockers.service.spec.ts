// What stands in the way: whose it is, what is refused, and clearing it once (blockers.service.ts).
import { ErrorCode } from '../shared/errors/api-error';
import { BlockersService } from './blockers.service';

const manager = { id: 'boss', organizationId: 'org' };

const setup = () => {
  const rows: any[] = [{ id: 'b0', organizationId: 'org', kind: 'material', place: 'Packing', clearedAt: null }];
  const blockers = {
    find: jest.fn(async ({ where }) => rows.filter((row) => row.organizationId === where.organizationId && !row.clearedAt)),
    findOne: jest.fn(async ({ where }) => rows.find((row) => row.id === where.id && row.organizationId === where.organizationId) ?? null),
    create: jest.fn((row) => row),
    save: jest.fn(async (row) => {
      if (!rows.includes(row)) rows.push({ id: `b${rows.length}`, clearedAt: null, ...row });
      return row;
    }),
  };
  const departments = { findOne: jest.fn(async ({ where }) => (where.id === 'd1' && where.organizationId === 'org' ? { id: 'd1' } : null)) };
  return { service: new BlockersService(blockers as any, departments as any), rows, blockers };
};
const code = (promise: Promise<unknown>) => promise.then(() => 'no refusal', (error) => error.getResponse().errorCode);

describe('what stands in the way', () => {
  it('is recorded with who said it, and shown until it is cleared', async () => {
    const { service, rows } = setup();
    const open = await service.add({ kind: 'equipment', place: '  Forklift ', departmentId: 'd1' }, manager);
    expect(open.map((row) => row.place)).toEqual(['Packing', 'Forklift']);
    expect(rows[1]).toMatchObject({ kind: 'equipment', departmentId: 'd1', reportedBy: 'boss' });

    await expect(service.clear('b0', manager)).resolves.toHaveLength(1);
    expect(rows[0]).toMatchObject({ clearedBy: 'boss', clearedAt: expect.any(Date) });
  });

  it('keeps who cleared it first', async () => {
    const { service, rows } = setup();
    await service.clear('b0', manager);
    await service.clear('b0', { ...manager, id: 'other' });
    expect(rows[0].clearedBy).toBe('boss');
  });

  it('refuses an empty place, another organisation’s department and another organisation’s blocker', async () => {
    const { service, blockers } = setup();
    expect(await code(service.add({ kind: 'people', place: '   ' }, manager))).toBe(ErrorCode.ValidationFailed);
    expect(await code(service.add({ kind: 'people', place: 'Shift 2', departmentId: 'theirs' }, manager))).toBe(ErrorCode.ResourceNotFound);
    expect(await code(service.clear('b0', { id: 'x', organizationId: 'elsewhere' }))).toBe(ErrorCode.ResourceNotFound);
    expect(blockers.save).not.toHaveBeenCalled();
  });
});
