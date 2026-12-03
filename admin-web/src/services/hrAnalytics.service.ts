/**
 * API client for HR analytics (PLAN_V2 M10): /analytics/hr and /analytics/hr.csv (backend
 * operations/hr-analytics.controller.ts). The demo workspace shows its own few people with nothing measured yet.
 */
import { api, get, isDemoMode } from './api';

export interface HrOverview {
  period: string;
  people: number;
  levels: Record<string, number>;
  grades: Record<string, number>;
  kpiByDepartment: Array<{ departmentId: string | null; name: string; people: number; average: number | null }>;
  trainingNeeds: Array<{ name: string; people: number }>;
  promotion: { aiming: number; ready: number };
  credits: { earned: number; spent: number; spenders: number };
  retention: { atStart: number; stayed: number; rate: number | null; joined: number };
  feeling: number | null;
}

const demo = (period: string): HrOverview => ({
  period,
  people: 3,
  levels: { Q1: 0, Q2: 0, Q3: 0, Q4: 0, Q5: 0, none: 3 },
  grades: { G1: 0, G2: 0, G3: 0, G4: 0, G5: 0, ungraded: 0 },
  kpiByDepartment: [],
  trainingNeeds: [],
  promotion: { aiming: 0, ready: 0 },
  credits: { earned: 0, spent: 0, spenders: 0 },
  retention: { atStart: 3, stayed: 3, rate: 100, joined: 0 },
  feeling: null,
});

export const hrAnalyticsService = {
  overview: (period: string): Promise<HrOverview> => (isDemoMode() ? Promise.resolve(demo(period)) : get<HrOverview>(`/analytics/hr?period=${period}`)),

  /** The CSV file itself, through the signed-in client so the session goes with it. */
  csv: async (period: string): Promise<Blob> => {
    if (isDemoMode()) return new Blob(['"figure","item","value"\n'], { type: 'text/csv' });
    const response = await api.get(`/analytics/hr.csv?period=${period}`, { responseType: 'blob' });
    return response.data as Blob;
  },
};
