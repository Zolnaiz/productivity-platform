/**
 * API client for notes, daily goals, focus sessions and badges.
 */
import { Badge, DailyGoal, FocusSession, Note } from '../types/productivity.types';
import { del, get, getAccessToken, isDemoMode, localId, patch, post, shouldUseDemoFallback } from './api';
import { dayOfStamp, localDay } from '../utils/localDay';

type ProductivityKey = 'notes' | 'goals' | 'focusSessions' | 'badges';
type ApiEnvelope<T> = T | { data: T; success?: boolean };

const today = () => localDay();

const defaults = {
  notes: [
    {
      id: 'n1',
      title: 'Monthly report idea',
      content: 'Include completed tasks, tracked hours, blockers, audit score, and next month priorities.',
      tag: 'report',
      createdAt: today(),
    },
  ] as Note[],
  goals: [
    { id: 'g1', title: 'Finish operations MVP shell', date: today(), completed: true },
    { id: 'g2', title: 'Add daily productivity tools', date: today(), completed: false },
  ] as DailyGoal[],
  focusSessions: [
    { id: 'f1', title: 'Backend operations module', minutes: 50, date: today() },
    { id: 'f2', title: 'Audit UI flow', minutes: 25, date: today() },
  ] as FocusSession[],
  badges: [
    // Demo only: a signed-in account's badges come from its own records on the server.
    { id: 'firstWorkLog', earned: true, current: 1, target: 1 },
    { id: 'auditStarter', earned: true, current: 1, target: 1 },
    { id: 'focusStreak', earned: false, current: 2, target: 3 },
  ] as Badge[],
};

const storageKey = (key: ProductivityKey) => `productivity-demo-${key}`;

const read = <T>(key: ProductivityKey): T[] => {
  const stored = localStorage.getItem(storageKey(key));
  if (stored) {
    try {
      return JSON.parse(stored) as T[];
    } catch {
      localStorage.removeItem(storageKey(key));
    }
  }

  const initial = defaults[key] as T[];
  localStorage.setItem(storageKey(key), JSON.stringify(initial));
  return initial;
};

const write = <T>(key: ProductivityKey, items: T[]) => {
  localStorage.setItem(storageKey(key), JSON.stringify(items));
  return items;
};

/** Demo-workspace ids carry `demo-`, so moveLocalNotes can tell them from this browser's own offline notes. */
const create = <T extends { id: string }>(key: ProductivityKey, data: Omit<T, 'id'>) => {
  const item = { ...data, id: localId(isDemoMode() ? 'demo' : 'local') } as T;
  write(key, [item, ...read<T>(key)]);
  return item;
};

const update = <T extends { id: string }>(key: ProductivityKey, id: string, data: Partial<T>) => {
  const updated = read<T>(key).map((item) => (item.id === id ? { ...item, ...data } : item));
  const item = write(key, updated).find((current) => current.id === id);

  if (!item) {
    throw new Error(`Demo ${key} item not found.`);
  }

  return item;
};

const unwrap = <T>(response: ApiEnvelope<T>): T => {
  if (response && typeof response === 'object' && 'data' in response) {
    return response.data as T;
  }

  return response as T;
};

const hasRealAccessToken = () => Boolean(getAccessToken()) && !isDemoMode();

const resolveDemoData = <T>(demoData: T | (() => T)): T =>
  typeof demoData === 'function' ? (demoData as () => T)() : demoData;

const withoutClientScopedFields = <T extends { id?: string; organizationId?: string; userId?: string }>(
  data: Partial<T>,
) => {
  const payload = { ...data };
  delete payload.id;
  delete payload.organizationId;
  delete payload.userId;
  delete (payload as Record<string, unknown>).createdAt;
  delete (payload as Record<string, unknown>).updatedAt;
  return payload;
};

const fallback = async <T>(request: () => Promise<ApiEnvelope<T>>, demoData: T | (() => T)): Promise<T> => {
  if (!hasRealAccessToken()) {
    return resolveDemoData(demoData);
  }

  try {
    return unwrap(await request());
  } catch (error) {
    if (!shouldUseDemoFallback(error)) {
      // The server's own answer (403, 400, 404…), so the page can say what it
      // said; a new Error here made every refusal read as "offline".
      throw error;
    }
    return resolveDemoData(demoData);
  }
};

/** Set once this browser's own notes have been copied to the server. */
const notesMovedKey = 'productivity-notes-moved-to-server';

const fromServer = (note: Note & { createdAt?: string }) => ({ ...note, createdAt: dayOfStamp(note.createdAt) });

/**
 * Notes written in this browser before they were kept on the server, copied
 * up once so nobody loses what they wrote. The demo's sample notes, and notes
 * written in the demo workspace (`demo-` ids), stay behind.
 */
const moveLocalNotes = async () => {
  if (localStorage.getItem(notesMovedKey)) return;
  const stored = localStorage.getItem(storageKey('notes'));
  const sampleIds = new Set((defaults.notes as Note[]).map((note) => note.id));
  const own = stored ? (JSON.parse(stored) as Note[]).filter((note) => !sampleIds.has(note.id) && !note.id.startsWith('demo-')) : [];
  for (const note of own) {
    await post('/notes', { title: note.title, content: note.content, ...(note.tag ? { tag: note.tag } : {}) });
  }
  localStorage.setItem(notesMovedKey, new Date().toISOString());
};

export const productivityService = {
  getNotes: async () => {
    if (!hasRealAccessToken()) return read<Note>('notes');
    try {
      await moveLocalNotes();
    } catch {
      // Left for the next visit; the server's notes are still shown.
    }
    return fallback<Note[]>(async () => unwrap(await get<Note[]>('/notes')).map(fromServer), () => read<Note>('notes'));
  },
  createNote: async (data: Omit<Note, 'id'>) => {
    if (!hasRealAccessToken()) return create<Note>('notes', data);
    return fromServer(unwrap(await post<Note>('/notes', { title: data.title, content: data.content, ...(data.tag ? { tag: data.tag } : {}) })));
  },
  /** Pins or unpins, sets or clears the reminder day. Only for notes kept on the server. */
  updateNote: async (id: string, change: { pinned?: boolean; remindOn?: string | null }) => {
    if (!hasRealAccessToken()) {
      const notes = read<Note>('notes').map((note) => (note.id === id ? { ...note, ...change } : note));
      write<Note>('notes', notes);
      return notes.find((note) => note.id === id)!;
    }
    return fromServer(unwrap(await patch<Note>(`/notes/${id}`, change)));
  },
  /** Turns a note into the author's own task (server only). */
  noteToTask: async (id: string) => unwrap(await post<{ taskId: string }>(`/notes/${id}/task`, {})),
  deleteNote: async (id: string) => {
    if (!hasRealAccessToken()) {
      write<Note>('notes', read<Note>('notes').filter((note) => note.id !== id));
      return;
    }
    await del(`/notes/${id}`);
  },
  getGoals: (date?: string) =>
    fallback<DailyGoal[]>(
      () => get('/daily-goals', date ? { date } : undefined),
      read<DailyGoal>('goals').filter((goal) => !date || goal.date === date),
    ),
  createGoal: (data: Omit<DailyGoal, 'id'>) => {
    if (!hasRealAccessToken()) {
      return Promise.resolve(create<DailyGoal>('goals', data));
    }

    return fallback<DailyGoal>(
      () => post('/daily-goals', withoutClientScopedFields(data)),
      () => create<DailyGoal>('goals', data),
    );
  },
  updateGoal: (id: string, data: Partial<DailyGoal>) => {
    if (!hasRealAccessToken()) {
      return Promise.resolve(update<DailyGoal>('goals', id, data));
    }

    return fallback<DailyGoal>(
      () => patch(`/daily-goals/${id}`, withoutClientScopedFields(data)),
      () => update<DailyGoal>('goals', id, data),
    );
  },
  getFocusSessions: () =>
    fallback<FocusSession[]>(() => get('/focus-sessions'), () => read<FocusSession>('focusSessions')),
  createFocusSession: async (data: Omit<FocusSession, 'id'>) => {
    if (!hasRealAccessToken()) return create<FocusSession>('focusSessions', data);
    return unwrap(await post<FocusSession>('/focus-sessions', { title: data.title, minutes: data.minutes, date: data.date }));
  },
  getBadges: () => fallback<Badge[]>(() => get('/badges'), () => read<Badge>('badges')),
};
