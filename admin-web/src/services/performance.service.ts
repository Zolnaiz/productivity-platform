/**
 * API client for performance (PLAN_V2 M6): /performance/kpis, /performance/reviews, /performance/feedback (backend
 * operations/performance.controller.ts). The demo workspace keeps no reviews, so it shows empty periods.
 */
import { get, isDemoMode, patch, post, put } from './api';

export interface Kpi {
  id: string;
  userId: string;
  title: string;
  description: string;
  unit: string;
  method: 'higher' | 'lower' | 'range' | 'milestone' | 'rating';
  source: 'manual' | 'k1_on_time' | 'tasks_done' | 'project_progress' | 'audit_score';
  sourceRef?: string | null;
  period: string;
  target?: number | null;
  rangeMin?: number | null;
  rangeMax?: number | null;
  milestones: Array<{ title: string; done: boolean }>;
  actual: number | null;
  achievement: number | null;
  weight: number;
  verifiedBy?: string | null;
}

export interface Scorecard {
  userId: string;
  period: string;
  kpis: Kpi[];
  score: number | null;
  suggestedRating: number | null;
  weightsComplete: boolean;
}

export interface Review {
  id?: string;
  userId: string;
  period: string;
  stage: 'self' | 'manager' | 'hr' | 'approved';
  selfRating?: number | null;
  selfNote: string;
  managerRating?: number | null;
  managerNote: string;
  strengths: string;
  improvements: string;
  goals: string;
  hrNote: string;
  finalRating?: number | null;
  kpiScore?: number | null;
  acknowledgedAt?: string | null;
  employeeComment: string;
  disputed: boolean;
}

export interface FeedbackView {
  manager: Array<{ strengths: string; improvements: string }>;
  peers: Array<{ strengths: string; improvements: string }>;
  peersWaiting: number;
}

const empty = (period: string): { review: Review; scorecard: Scorecard; feedback: FeedbackView } => ({
  review: { userId: 'u1', period, stage: 'self', selfNote: '', managerNote: '', strengths: '', improvements: '', goals: '', hrNote: '', employeeComment: '', disputed: false },
  scorecard: { userId: 'u1', period, kpis: [], score: null, suggestedRating: null, weightsComplete: false },
  feedback: { manager: [], peers: [], peersWaiting: 0 },
});

const who = (userId?: string) => (userId ? `&userId=${userId}` : '');

export const performanceService = {
  review: (period: string, userId?: string) =>
    isDemoMode() ? Promise.resolve(empty(period)) : get<ReturnType<typeof empty>>(`/performance/reviews?period=${period}${who(userId)}`),

  addKpi: (userId: string, kpi: Record<string, unknown>) => post<Scorecard>(`/performance/kpis/${userId}`, kpi),

  updateKpi: (id: string, change: Record<string, unknown>) => patch<Scorecard>(`/performance/kpis/item/${id}`, change),

  writeReview: (userId: string, period: string, step: Record<string, unknown>) =>
    put<Review>(`/performance/reviews/${userId}/${period}`, step),

  acknowledge: (period: string, comment: string, disputed: boolean) =>
    post<Review>(`/performance/reviews/${period}/acknowledge`, { comment, disputed }),

  giveFeedback: (userId: string, period: string, strengths: string, improvements: string) =>
    put<{ saved: boolean }>(`/performance/feedback/${userId}/${period}`, { strengths, improvements }),
};
