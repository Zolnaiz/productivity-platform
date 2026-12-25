import { get, getAccessToken, isDemoMode, patch, shouldUseDemoFallback, put } from './api';

/**
 * What somebody has been told.
 *
 * Distinct from the action centre, which is a view the browser assembles from
 * tasks, audits and expenses every time it is opened. This is delivery: a
 * record addressed to one person, with the words of the work it points at, and
 * a mark for whether they have read it.
 */
export interface Notification {
  id: string;
  userId: string;
  kind: string;
  title: string;
  /**
   * The title as a key and its parts, when the server raised it.
   *
   * An inbox is read in the reader's own language or it is not read; `title`
   * is the English copy an email and an export use. See
   * `components/common/raisedText.ts`.
   */
  titleKey?: string;
  titleParams?: Record<string, string | number>;
  body: string;
  /** The body as a key and its parts; `body` is the English, for email. */
  bodyKey?: string;
  bodyParams?: Record<string, string | number>;
  link: string;
  sourceType?: string;
  sourceId?: string;
  readAt?: string | null;
  createdAt?: string;
}

const storageKey = 'productivity-demo-notifications';

const now = () => new Date().toISOString();

/**
 * The demo's inbox.
 *
 * Demo mode has no server to deliver anything, so this stands in — with two
 * notifications of the kind the scheduler raises, because an empty inbox is
 * indistinguishable from a feature that was never built.
 */
const demoNotifications = (): Notification[] => [
  {
    id: 'demo-notification-1',
    userId: 'u1',
    kind: 'task_assigned',
    title: 'Tier 1 5S audit due: A03 - Storage',
    // The demo carries what the server would: the English copy and the key,
    // so a Mongolian reader sees the demo in Mongolian too.
    titleKey: 'raised.tierAuditDue',
    titleParams: { layer: 'Tier 1', place: 'A03 - Storage' },
    body: 'Due 2026-06-24',
    bodyKey: 'raised.dueOn',
    bodyParams: { date: '2026-06-24' },
    link: '/tasks',
    sourceType: 'work_task',
    sourceId: 't4',
    readAt: null,
    createdAt: '2026-06-24T06:00:00.000Z',
  },
  {
    id: 'demo-notification-2',
    userId: 'u1',
    kind: 'task_assigned',
    title: 'Red-tag decision due: Unowned supply box',
    titleKey: 'raised.redTagDecision',
    titleParams: { item: 'Unowned supply box' },
    body: 'Due 2026-06-23',
    bodyKey: 'raised.dueOn',
    bodyParams: { date: '2026-06-23' },
    link: '/tasks',
    sourceType: 'work_task',
    sourceId: 't5',
    readAt: '2026-06-23T09:12:00.000Z',
    createdAt: '2026-06-23T06:00:00.000Z',
  },
];

const readDemo = (): Notification[] => {
  const stored = localStorage.getItem(storageKey);

  if (stored) {
    try {
      return JSON.parse(stored) as Notification[];
    } catch {
      localStorage.removeItem(storageKey);
    }
  }

  const seeded = demoNotifications();
  localStorage.setItem(storageKey, JSON.stringify(seeded));

  return seeded;
};

const writeDemo = (notifications: Notification[]) => {
  localStorage.setItem(storageKey, JSON.stringify(notifications));

  return notifications;
};

const hasRealAccessToken = () => Boolean(getAccessToken()) && !isDemoMode();

const fallback = async <T>(request: () => Promise<T>, demoData: () => T): Promise<T> => {
  if (!hasRealAccessToken()) return demoData();

  try {
    return await request();
  } catch (error) {
    if (!shouldUseDemoFallback(error)) {
      // The server's own answer (403, 400, 404…), so the page can say what it
      // said; a new Error here made every refusal read as "offline".
      throw error;
    }

    return demoData();
  }
};

/** One kind of notification and whether it also comes by e-mail (backend notification-prefs.ts). */
export interface EmailChoice {
  category: string;
  email: boolean;
  /** Must reach the person: cannot be turned off. */
  locked: boolean;
}

export interface TaskReceipt {
  userId: string;
  kind: string;
  toldAt: string;
  readAt: string | null;
}

/** Whoever shows how many are unread (hooks/useUnreadCount.ts), told when that has changed in this tab. */
const readListeners = new Set<() => void>();

const announceRead = <T>(result: T): T => {
  readListeners.forEach((listener) => listener());

  return result;
};

export const notificationService = {
  /** Calls `listener` after something is marked read; answers with how to stop. */
  onRead: (listener: () => void) => {
    readListeners.add(listener);

    return () => {
      readListeners.delete(listener);
    };
  },

  /** My e-mail choices; the demo workspace sends no e-mail, so it has none. */
  emailChoices: (): Promise<EmailChoice[]> =>
    isDemoMode() ? Promise.resolve([]) : get<EmailChoice[]>('/notifications/preferences'),

  setEmailChoices: (choices: Record<string, boolean>): Promise<EmailChoice[]> =>
    put<EmailChoice[]>('/notifications/preferences', choices),

  /** Who was told about a task and whether they read it (for whoever gives out work). */
  taskReceipts: (taskId: string): Promise<TaskReceipt[]> =>
    isDemoMode() ? Promise.resolve([]) : get<TaskReceipt[]>(`/notifications/receipts/task/${taskId}`),

  list: () => fallback<Notification[]>(() => get<Notification[]>('/notifications'), readDemo),

  unreadCount: () =>
    fallback<{ unread: number }>(
      () => get<{ unread: number }>('/notifications/unread-count'),
      () => ({ unread: readDemo().filter((item) => !item.readAt).length }),
    ),

  markRead: (id: string) =>
    fallback<{ id: string; read: boolean }>(
      () => patch<{ id: string; read: boolean }>(`/notifications/${id}/read`, {}),
      () => {
        writeDemo(readDemo().map((item) => (item.id === id ? { ...item, readAt: now() } : item)));

        return { id, read: true };
      },
    ).then(announceRead),

  markAllRead: () =>
    fallback<{ read: number }>(
      () => patch<{ read: number }>('/notifications/read-all', {}),
      () => {
        const unread = readDemo().filter((item) => !item.readAt).length;
        writeDemo(readDemo().map((item) => ({ ...item, readAt: item.readAt ?? now() })));

        return { read: unread };
      },
    ).then(announceRead),
};
