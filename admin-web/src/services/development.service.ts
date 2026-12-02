/**
 * API client for development (PLAN_V2 M8): /development/plan, /development/goals, /development/credits (backend
 * operations/development.controller.ts). The demo workspace has no plan or ledger, so it shows empty ones.
 */
import { get, isDemoMode, patch, post } from './api';

export type LearningKind = 'experience' | 'social' | 'formal';

export interface Goal {
  id: string;
  skill: string;
  currentLevel: number;
  targetLevel: number;
  kind: LearningKind;
  action: string;
  dueDate: string | null;
  status: 'planned' | 'in_progress' | 'done';
  outcome: string;
  verifiedBy?: string | null;
}

export interface Plan {
  userId: string;
  goals: Goal[];
  mix: Record<LearningKind, number>;
  targetMix: Record<LearningKind, number>;
  suggestions: Array<{ skill: string; currentLevel: number; targetLevel: number; kind: LearningKind }>;
}

export interface CreditLine {
  id: string;
  amount: number;
  reason: string;
  key: string;
  on: string;
  note: string;
}

export interface Credits {
  userId: string;
  lines: CreditLine[];
  balance: { earned: number; used: number; expired: number; available: number };
  rules: Record<string, number>;
}

const who = (userId?: string) => (userId ? `?userId=${userId}` : '');
const mix = { experience: 0, social: 0, formal: 0 };

export const developmentService = {
  plan: (userId?: string): Promise<Plan> =>
    isDemoMode()
      ? Promise.resolve({ userId: 'u1', goals: [], mix, targetMix: { experience: 70, social: 20, formal: 10 }, suggestions: [] })
      : get<Plan>(`/development/plan${who(userId)}`),
  addGoal: (goal: Record<string, unknown>): Promise<Plan> => post<Plan>('/development/plan', goal),
  updateGoal: (id: string, change: Record<string, unknown>): Promise<Plan> => patch<Plan>(`/development/goals/${id}`, change),
  credits: (userId?: string): Promise<Credits> =>
    isDemoMode()
      ? Promise.resolve({ userId: 'u1', lines: [], balance: { earned: 0, used: 0, expired: 0, available: 0 }, rules: {} })
      : get<Credits>(`/development/credits${who(userId)}`),
  spend: (title: string, amount: number, reason: string): Promise<Credits> => post<Credits>('/development/credits/spend', { title, amount, reason }),
  awardNow: (month: string) => post<{ month: string; awarded: number }>('/development/credits/award', { month }),
  reverse: (entryId: string): Promise<Credits> => post<Credits>(`/development/credits/reverse/${entryId}`),
};
