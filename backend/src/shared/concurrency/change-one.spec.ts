/** Unit tests for change-one.ts: a row is read, changed and written back in one transaction, with the row locked. */
import { withLockedRow } from '../../../test/support/locked-row';
import { changeOne } from './change-one';

const table = (row: Record<string, unknown> | null) => {
  const rows = { find: jest.fn(), findOne: jest.fn(), save: jest.fn(async (value) => ({ ...value, saved: true })) };
  const repository = withLockedRow(rows);
  repository.findOne.mockResolvedValue(row);
  return repository;
};

describe('changing a row several people write', () => {
  it('locks the row it reads, and saves it as changed', async () => {
    const repository = table({ id: 'l1', tags: ['a'] });

    const saved = await changeOne(repository as never, { id: 'l1' } as never, (row: any) => {
      row.tags = [...row.tags, 'b'];
    });

    expect(repository.manager.transaction).toHaveBeenCalledTimes(1);
    expect(repository.findOne).toHaveBeenCalledWith({ where: { id: 'l1' }, lock: { mode: 'pessimistic_write' } });
    expect(saved).toEqual({ id: 'l1', tags: ['a', 'b'], saved: true });
  });

  it('saves nothing when the change says there is nothing to save', async () => {
    const repository = table({ id: 'l1' });

    expect(await changeOne(repository as never, { id: 'l1' } as never, () => false)).toEqual({ id: 'l1' });
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('answers null for a row that is not there, without calling the change', async () => {
    const change = jest.fn();

    expect(await changeOne(table(null) as never, { id: 'gone' } as never, change)).toBeNull();
    expect(change).not.toHaveBeenCalled();
  });

  it('writes nothing when the change refuses', async () => {
    const repository = table({ id: 'l1' });
    const refuse = () => {
      throw new Error('no such area');
    };

    await expect(changeOne(repository as never, { id: 'l1' } as never, refuse)).rejects.toThrow('no such area');
    expect(repository.save).not.toHaveBeenCalled();
  });
});
