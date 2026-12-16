/** Unit test for active-accounts.ts: ActiveAccounts, the cached account lookup behind OperationsAuthGuard. */
import { ActiveAccounts } from './active-accounts';

describe('ActiveAccounts', () => {
  const row = { id: 'user-1', isActive: true, tokenVersion: 2 };
  let repository: { findOne: jest.Mock };
  let accounts: ActiveAccounts;
  let now: number;

  beforeEach(() => {
    now = Date.parse('2026-12-16T03:00:00.000Z');
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    repository = { findOne: jest.fn(async () => ({ ...row })) };
    accounts = new ActiveAccounts(repository as any);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('reads only what the guard needs from the user row', async () => {
    await expect(accounts.find('user-1')).resolves.toEqual({ isActive: true, tokenVersion: 2 });
    expect(repository.findOne).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      select: { id: true, isActive: true, tokenVersion: true },
    });
  });

  it('answers repeat requests from memory for 30 seconds, then reads again', async () => {
    await accounts.find('user-1');
    now += 29_000;
    await accounts.find('user-1');
    expect(repository.findOne).toHaveBeenCalledTimes(1);

    // Deactivated meanwhile: seen once the cached answer runs out.
    repository.findOne.mockResolvedValue({ ...row, isActive: false });
    now += 2_000;
    await expect(accounts.find('user-1')).resolves.toEqual({ isActive: false, tokenVersion: 2 });
    expect(repository.findOne).toHaveBeenCalledTimes(2);
  });

  it('reads again when a token is newer than the cached version, so a fresh sign-in is not refused', async () => {
    await accounts.find('user-1', 2);
    repository.findOne.mockResolvedValue({ ...row, tokenVersion: 3 });

    await expect(accounts.find('user-1', 3)).resolves.toEqual({ isActive: true, tokenVersion: 3 });
    // An older token does not force a read: the cached answer already refuses it.
    await accounts.find('user-1', 2);
    expect(repository.findOne).toHaveBeenCalledTimes(2);
  });

  it('remembers a missing account too, so a deleted user cannot cost a query per request', async () => {
    repository.findOne.mockResolvedValue(null);

    await expect(accounts.find('gone')).resolves.toBeNull();
    await expect(accounts.find('gone')).resolves.toBeNull();
    expect(repository.findOne).toHaveBeenCalledTimes(1);
  });
});
