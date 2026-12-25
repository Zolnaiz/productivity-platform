/** Unit test for useUnreadCount.ts: the count beside "Notifications" follows what is read and what arrives. */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNREAD_REFRESH_MS, useUnreadCount } from './useUnreadCount';

const inbox = vi.hoisted(() => ({
  unreadCount: vi.fn(),
  listeners: new Set<() => void>(),
}));

vi.mock('../services/notification.service', () => ({
  notificationService: {
    unreadCount: inbox.unreadCount,
    onRead: (listener: () => void) => {
      inbox.listeners.add(listener);
      return () => inbox.listeners.delete(listener);
    },
  },
}));

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
const say = (unread: number) => inbox.unreadCount.mockResolvedValue({ unread });
const look = (state: 'visible' | 'hidden') => Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });

describe('useUnreadCount', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    inbox.unreadCount.mockReset();
    inbox.listeners.clear();
    look('visible');
  });

  afterEach(() => vi.useRealTimers());

  it('goes down as soon as something is read', async () => {
    say(3);
    const { result } = renderHook(() => useUnreadCount());
    await settle();
    expect(result.current).toBe(3);

    say(0);
    act(() => inbox.listeners.forEach((listener) => listener()));
    await settle();

    expect(result.current).toBe(0);
  });

  it('goes up within a minute of something arriving', async () => {
    say(0);
    const { result } = renderHook(() => useUnreadCount());
    await settle();

    say(1);
    await act(async () => { await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MS); });

    expect(result.current).toBe(1);
  });

  it('does not ask while the tab is hidden, and asks when it is looked at again', async () => {
    say(0);
    const { result } = renderHook(() => useUnreadCount());
    await settle();

    look('hidden');
    say(4);
    await act(async () => { await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MS * 3); });
    expect(inbox.unreadCount).toHaveBeenCalledTimes(1);

    look('visible');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await settle();
    expect(result.current).toBe(4);
  });

  it('keeps the last count when the server cannot be asked, and stops asking once the page is gone', async () => {
    say(2);
    const { result, unmount } = renderHook(() => useUnreadCount());
    await settle();

    inbox.unreadCount.mockRejectedValue(new Error('offline'));
    await act(async () => { await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MS); });
    expect(result.current).toBe(2);

    unmount();
    const asked = inbox.unreadCount.mock.calls.length;
    await vi.advanceTimersByTimeAsync(UNREAD_REFRESH_MS * 2);
    expect(inbox.unreadCount).toHaveBeenCalledTimes(asked);
    expect(inbox.listeners.size).toBe(0);
  });
});
