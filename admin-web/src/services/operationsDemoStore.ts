/**
 * The demo workspace's storage: one localStorage list per collection.
 *
 * `operations.service` reads and writes through these helpers whenever the
 * API is not used (demo mode, or a development fallback); the demo rules and
 * reports build on them too.
 */
import { localId } from './api';
import { WorkTask } from '../types/operations.types';
import { DemoKey, demoSeed } from './operationsDemoSeed';

export const storageKey = (key: DemoKey) => `productivity-demo-${key}`;

export const withDemoScope = <T extends Record<string, any>>(key: DemoKey, item: T): T => {
  const scoped: Record<string, any> = {
    organizationId: 'demo-org',
    ...item,
  };

  if ((key === 'workLogs' || key === 'timeEntries') && !scoped.userId) {
    scoped.userId = 'u1';
  }

  if (key === 'goals' && !scoped.userId) {
    scoped.userId = 'u1';
  }

  if (key === 'tasks') {
    if (!scoped.assigneeId) scoped.assigneeId = 'u1';
    if (!scoped.reporterId) scoped.reporterId = 'u1';
  }

  if (key === 'auditRuns' && !scoped.auditorId) {
    scoped.auditorId = 'u1';
  }

  return scoped as T;
};

export const readDemo = <T>(key: DemoKey): T[] => {
  const stored = localStorage.getItem(storageKey(key));
  if (stored) {
    let parsed: T[];
    try {
      parsed = (JSON.parse(stored) as T[]).map((item) => withDemoScope(key, item as Record<string, any>) as T);
    } catch {
      localStorage.removeItem(storageKey(key));
      parsed = [];
    }
    const initial = (demoSeed[key] as T[]).map((item) => withDemoScope(key, item as Record<string, any>) as T);
    const merged = [
      ...parsed,
      ...initial.filter(
        (defaultItem: any) => !parsed.some((storedItem: any) => storedItem.id === defaultItem.id),
      ),
    ];
    if (merged.length !== parsed.length) {
      localStorage.setItem(storageKey(key), JSON.stringify(merged));
    }
    return merged;
  }

  const initial = (demoSeed[key] as T[]).map((item) => withDemoScope(key, item as Record<string, any>) as T);
  localStorage.setItem(storageKey(key), JSON.stringify(initial));
  return initial;
};

export const writeDemo = <T>(key: DemoKey, items: T[]) => {
  localStorage.setItem(storageKey(key), JSON.stringify(items));
  return items;
};

export const createDemo = <T extends { id: string }>(key: DemoKey, data: Partial<T>) => {
  const items = readDemo<T>(key);
  // The server stamps createdAt; the demo store has to as well, or anything
  // that shows when a record was made renders a dash.
  const stamp = new Date().toISOString();
  const item = {
    createdAt: stamp,
    updatedAt: stamp,
    ...data,
    id: data.id || localId(),
  } as unknown as T;
  writeDemo(key, [item, ...items]);
  return item;
};

/** Mirrors `OperationsService.findOpenTaskForSource`. */
export const findOpenDemoTaskForSource = (data: Partial<WorkTask>) => {
  if (!data.sourceType || !data.sourceId) return undefined;

  return readDemo<WorkTask>('tasks').find(
    (task) =>
      task.sourceType === data.sourceType && task.sourceId === data.sourceId && task.status !== 'done',
  );
};


export const updateDemo = <T extends { id: string }>(key: DemoKey, id: string, data: Partial<T>) => {
  const items = readDemo<T>(key);
  // Stamped like the server does, so "nothing has changed for three days" can
  // be asked of the demo too.
  const updatedAt = new Date().toISOString();
  const updated = items.map((item) => (item.id === id ? { ...item, ...data, updatedAt } : item));
  writeDemo(key, updated);
  return updated.find((item) => item.id === id) as T;
};

export const deleteDemo = <T extends { id: string }>(key: DemoKey, id: string) => {
  const items = readDemo<T>(key);
  writeDemo(
    key,
    items.filter((item) => item.id !== id),
  );
  return { id, deleted: true };
};
