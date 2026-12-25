/**
 * How many things somebody has been told and not read, kept current.
 *
 * It was read once, when the first page opened, and kept that figure all day whatever arrived or was read. Now it is
 * read again when something is marked read, every minute while the tab is looked at, and when the tab comes back.
 */
import { useEffect, useState } from 'react';
import { notificationService } from '../services/notification.service';

export const UNREAD_REFRESH_MS = 60_000;

export const useUnreadCount = (): number => {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let active = true;

    const read = () =>
      notificationService
        .unreadCount()
        .then((result) => active && setUnread(result.unread))
        // The last figure stays: a count that is wrong is worse than one that is a minute old.
        .catch(() => undefined);
    const readIfLookedAt = () => {
      if (document.visibilityState === 'visible') void read();
    };

    void read();
    const stopListening = notificationService.onRead(() => void read());
    const timer = window.setInterval(readIfLookedAt, UNREAD_REFRESH_MS);
    document.addEventListener('visibilitychange', readIfLookedAt);

    return () => {
      active = false;
      stopListening();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', readIfLookedAt);
    };
  }, []);

  return unread;
};
