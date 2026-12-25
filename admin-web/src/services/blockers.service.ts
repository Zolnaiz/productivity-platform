/**
 * API client for what stands in the way of the work: /blockers (backend operations/blockers.controller.ts). Every
 * call answers with the open ones, the longest standing first. The demo workspace keeps them in this browser.
 */
import { get, isDemoMode, localId, patch, post } from './api';

export const BLOCKER_KINDS = ['material', 'equipment', 'information', 'people'] as const;
export type BlockerKind = (typeof BLOCKER_KINDS)[number];

export interface Blocker {
  id: string;
  kind: BlockerKind;
  /** The place or the thing, in the words of whoever said it. */
  place: string;
  departmentId?: string | null;
  createdAt: string;
}

const demoKey = 'productivity-demo-blockers';

const readDemo = (): Blocker[] => {
  try {
    return JSON.parse(localStorage.getItem(demoKey) || '[]') as Blocker[];
  } catch {
    return [];
  }
};

const demo = (change: (blockers: Blocker[]) => Blocker[] = (blockers) => blockers) => {
  const blockers = change(readDemo());
  try {
    localStorage.setItem(demoKey, JSON.stringify(blockers));
  } catch {
    // A private window keeps nothing; the screen still shows it until it is read again.
  }
  return Promise.resolve(blockers);
};

export const blockersService = {
  list: (): Promise<Blocker[]> => (isDemoMode() ? demo() : get('/blockers')),
  add: (input: { kind: BlockerKind; place: string; departmentId?: string }): Promise<Blocker[]> =>
    isDemoMode() ? demo((blockers) => [...blockers, { ...input, id: localId('blocker'), createdAt: new Date().toISOString() }]) : post('/blockers', input),
  clear: (id: string): Promise<Blocker[]> =>
    isDemoMode() ? demo((blockers) => blockers.filter((blocker) => blocker.id !== id)) : patch(`/blockers/${id}/clear`, {}),
};
