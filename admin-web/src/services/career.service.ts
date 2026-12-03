/**
 * API client for career (PLAN_V2 M7): /career, /career/target, /career/apply (backend operations/career.controller.ts).
 * The demo workspace has no positions with requirements, so its career is empty.
 */
import { get, isDemoMode, post, put } from './api';

export interface Career {
  userId: string;
  position: string | null;
  target: string | null;
  items: Array<{ kind: 'skill' | 'certificate' | 'training' | 'q_level' | 'years' | 'rating'; name: string; required: number; current: number; met: boolean }>;
  ready: boolean;
  waitingRequest: { id: string; approverId: string; submittedAt: string } | null;
}

const demo: Career = { userId: 'u1', position: null, target: null, items: [], ready: false, waitingRequest: null };

export const careerService = {
  mine: (): Promise<Career> => (isDemoMode() ? Promise.resolve(demo) : get<Career>('/career')),
  setTarget: (position: string | null): Promise<Career> => put<Career>('/career/target', { position }),
  apply: (reason: string): Promise<Career> => post<Career>('/career/apply', { reason }),
};
