/**
 * Unit test for notification.service.ts: the inbox from the server when signed in, the demo inbox in this browser
 * otherwise, falling back to it only where the API says a fallback is allowed, and e-mail choices and receipts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  demo: false,
  token: 'token' as string | null,
  fallbackAllowed: false,
  get: vi.fn(),
  patch: vi.fn(),
  put: vi.fn(),
}));

vi.mock('./api', () => ({
  get: mocks.get,
  patch: mocks.patch,
  put: mocks.put,
  getAccessToken: () => mocks.token,
  isDemoMode: () => mocks.demo,
  shouldUseDemoFallback: () => mocks.fallbackAllowed,
}));

const load = async () => (await import('./notification.service')).notificationService;

describe('notificationService', () => {
  beforeEach(() => {
    vi.resetModules();
    mocks.get.mockReset();
    mocks.patch.mockReset();
    mocks.put.mockReset();
    localStorage.clear();
    mocks.demo = false;
    mocks.token = 'token';
    mocks.fallbackAllowed = false;
  });

  describe('signed in to a server', () => {
    it('tells whoever shows a count once something is read, and says nothing when the server refused', async () => {
      const service = await load();
      const changed = vi.fn();
      const stop = service.onRead(changed);

      mocks.patch.mockRejectedValueOnce(new Error('refused'));
      await expect(service.markRead('n1')).rejects.toThrow('refused');
      expect(changed).not.toHaveBeenCalled();

      mocks.patch.mockResolvedValue({ id: 'n1', read: true });
      await service.markRead('n1');
      expect(changed).toHaveBeenCalledTimes(1);
      await service.markAllRead();
      expect(changed).toHaveBeenCalledTimes(2);

      stop();
      await service.markRead('n2');
      expect(changed).toHaveBeenCalledTimes(2);
    });

    it('reads and marks the inbox through the server', async () => {
      const service = await load();
      mocks.get.mockResolvedValueOnce([{ id: 'n1' }]).mockResolvedValueOnce({ unread: 3 });
      mocks.patch.mockResolvedValue({ id: 'n1', read: true });

      await expect(service.list()).resolves.toEqual([{ id: 'n1' }]);
      expect(mocks.get).toHaveBeenNthCalledWith(1, '/notifications');
      await expect(service.unreadCount()).resolves.toEqual({ unread: 3 });
      expect(mocks.get).toHaveBeenNthCalledWith(2, '/notifications/unread-count');
      await service.markRead('n1');
      expect(mocks.patch).toHaveBeenLastCalledWith('/notifications/n1/read', {});
      await service.markAllRead();
      expect(mocks.patch).toHaveBeenLastCalledWith('/notifications/read-all', {});
    });

    it('says the server failed rather than showing demo notifications as if they were real', async () => {
      const failure = new Error('500');
      mocks.get.mockRejectedValue(failure);

      // The server's own error, so the page can say what it said.
      await expect((await load()).list()).rejects.toBe(failure);
    });

    it('falls back to the demo inbox where the API allows it', async () => {
      mocks.fallbackAllowed = true;
      mocks.get.mockRejectedValue(new Error('offline'));

      const list = await (await load()).list();

      expect(list.map((item) => item.id)).toEqual(['demo-notification-1', 'demo-notification-2']);
    });

    it('reads and saves the e-mail choices, and a task’s receipts', async () => {
      const service = await load();
      mocks.get.mockResolvedValue([]);
      mocks.put.mockResolvedValue([]);

      await service.emailChoices();
      expect(mocks.get).toHaveBeenLastCalledWith('/notifications/preferences');
      await service.setEmailChoices({ tasks: false });
      expect(mocks.put).toHaveBeenLastCalledWith('/notifications/preferences', { tasks: false });
      await service.taskReceipts('t1');
      expect(mocks.get).toHaveBeenLastCalledWith('/notifications/receipts/task/t1');
    });
  });

  describe('in the demo workspace', () => {
    beforeEach(() => {
      mocks.demo = true;
    });

    it('seeds an inbox with one unread notification, and marks it read', async () => {
      const service = await load();
      expect(await service.unreadCount()).toEqual({ unread: 1 });

      await expect(service.markRead('demo-notification-1')).resolves.toEqual({ id: 'demo-notification-1', read: true });

      expect(await service.unreadCount()).toEqual({ unread: 0 });
      expect((await service.list()).find((item) => item.id === 'demo-notification-1')?.readAt).toEqual(expect.any(String));
      expect(mocks.get).not.toHaveBeenCalled();
    });

    it('marks everything read, saying how many were unread, and keeps the time an old one was read', async () => {
      const service = await load();

      await expect(service.markAllRead()).resolves.toEqual({ read: 1 });

      const list = await service.list();
      expect(list.every((item) => item.readAt)).toBe(true);
      expect(list.find((item) => item.id === 'demo-notification-2')?.readAt).toBe('2026-06-23T09:12:00.000Z');
    });

    it('has no e-mail choices or receipts to show', async () => {
      const service = await load();

      await expect(service.emailChoices()).resolves.toEqual([]);
      await expect(service.taskReceipts('t1')).resolves.toEqual([]);
    });

    it('seeds the inbox again when the stored one is broken', async () => {
      localStorage.setItem('productivity-demo-notifications', '{not json');

      expect(await (await load()).list()).toHaveLength(2);
    });
  });

  it('uses the demo inbox when nobody is signed in to a server', async () => {
    mocks.token = null;

    expect(await (await load()).list()).toHaveLength(2);
    expect(mocks.get).not.toHaveBeenCalled();
  });
});
