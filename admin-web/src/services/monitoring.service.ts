/**
 * API client for monitoring and evaluation (backend operations/me.controller.ts, routes under /monitoring): the
 * framework of pillars and indicators, typed values, what-ifs and relationships; the productivity accounts by
 * department with the national benchmark; and the workload what-if (/workload/what-if). The demo workspace has no
 * server: there the pages show an empty framework and say so.
 */
import { del, get, isDemoMode, patch, post, put } from './api';
import { localDay } from '../utils/localDay';

export type IndicatorSource =
  | 'manual'
  | 'on_time_rate'
  | 'late_days'
  | 'audit_score'
  | 'fix_days'
  | 'checkin_rate'
  | 'work_linkage'
  | 'completion_rate'
  | 'hours'
  | 'output_per_hour';

export const INDICATOR_SOURCES: IndicatorSource[] = [
  'manual',
  'on_time_rate',
  'late_days',
  'audit_score',
  'fix_days',
  'checkin_rate',
  'work_linkage',
  'completion_rate',
  'hours',
  'output_per_hour',
];

export type IndicatorStatus = 'achieved' | 'on_track' | 'at_risk' | 'off_track' | 'no_target' | 'no_data';

export interface Point {
  period: string;
  value: number | null;
}

export interface IndicatorInput {
  name: string;
  pillarId?: string | null;
  unit: string;
  direction: 'higher' | 'lower';
  source: IndicatorSource;
  departmentId?: string | null;
  baselinePeriod?: string | null;
  baselineValue?: number | null;
  targetPeriod?: string | null;
  targetValue?: number | null;
  weight: number;
  forecastMethod: 'trend' | 'growth';
}

export interface Indicator extends IndicatorInput {
  id: string;
  series: Point[];
  reading: {
    latest: Point | null;
    change: number | null;
    baseline: number | null;
    expected: number | null;
    index: number | null;
    forecast: Point[];
    atTarget: number | null;
    status: IndicatorStatus;
  };
}

export interface CompositePoint {
  period: string;
  value: number | null;
  coverage: number;
}

export interface Pillar {
  id: string;
  name: string;
  description: string;
  position: number;
  composite: CompositePoint[];
}

export interface Framework {
  month: string;
  months: string[];
  sector: string | null;
  pillars: Pillar[];
  indicators: Indicator[];
  composite: CompositePoint[];
}

export interface Simulation {
  indicatorId: string;
  monthlyGrowth: number;
  baseline: { forecast: Point[]; atTarget: number | null; status: IndicatorStatus };
  simulated: { forecast: Point[]; atTarget: number | null; status: IndicatorStatus };
  difference: Point[];
}

export interface Relationship {
  observations: number;
  regression: null | {
    n: number;
    degreesOfFreedom: number;
    rSquared: number;
    adjustedRSquared: number;
    coefficients: Array<{ name: string; estimate: number; standardError: number; t: number; p: number | null }>;
  };
}

export interface AccountRow {
  departmentId: string;
  period: string;
  output: number | null;
  hours: number;
  people: number;
  perHour: number | null;
  perPerson: number | null;
  payrollShare: number | null;
  perHourGrowth: number | null;
  shareOfOutput: number | null;
  gapIndex: number | null;
  small: boolean;
}

export interface SectorComparison {
  code: string;
  name: string;
  year: number;
  value: number;
  forecast: boolean;
  clamped: boolean;
  in2035: number;
  organisation: number | null;
  ratio: number | null;
}

export interface Productivity {
  months: string[];
  departments: Array<{ id: string; name: string }>;
  rows: AccountRow[];
  organisation: Array<{
    period: string;
    output: number | null;
    hours: number;
    people: number;
    perHour: number | null;
    perPerson: number | null;
    departmentsReported: number;
  }>;
  notes: Array<{ departmentId: string; period: string; note: string }>;
  benchmark: {
    sector: string | null;
    source: string;
    sectors: Array<{ code: string; name: string }>;
    annualPerPersonMillion: number | null;
    comparison: SectorComparison | null;
    total: SectorComparison | null;
  };
}

interface LoadFigures {
  open: number;
  hours: number;
  percent: number;
  level: 'free' | 'busy' | 'over';
  capacity: number;
}

export interface WorkloadWhatIfResult {
  today: string;
  people: Array<{ userId: string; baseline: LoadFigures; simulated: LoadFigures; difference: { hours: number; percent: number } }>;
  baseline: { over: number; busiest: number; spread: number };
  simulated: { over: number; busiest: number; spread: number };
}

const emptyFramework = (): Framework => {
  // This month on the reader's calendar: in UTC it is still last month until 08:00 on the 1st in Ulaanbaatar.
  const month = localDay(new Date()).slice(0, 7);
  return { month, months: [month], sector: null, pillars: [], indicators: [], composite: [] };
};

export const monitoringService = {
  framework: async (): Promise<Framework> => (isDemoMode() ? emptyFramework() : get<Framework>('/monitoring')),
  createPillar: (input: { name: string; description?: string; position?: number }) => post<Pillar>('/monitoring/pillars', input),
  updatePillar: (id: string, input: { name?: string; description?: string; position?: number }) => patch<Pillar>(`/monitoring/pillars/${id}`, input),
  removePillar: (id: string) => del(`/monitoring/pillars/${id}`),
  createIndicator: (input: IndicatorInput) => post<Indicator>('/monitoring/indicators', input),
  updateIndicator: (id: string, input: Partial<IndicatorInput>) => patch<Indicator>(`/monitoring/indicators/${id}`, input),
  removeIndicator: (id: string) => del(`/monitoring/indicators/${id}`),
  saveValue: (id: string, period: string, value: number) => put(`/monitoring/indicators/${id}/values/${period}`, { value }),
  removeValue: (id: string, period: string) => del(`/monitoring/indicators/${id}/values/${period}`),
  simulate: (id: string, monthlyGrowth: number) => post<Simulation>(`/monitoring/indicators/${id}/simulate`, { monthlyGrowth }),
  relationship: (indicatorId: string, withIds: string[]) => post<Relationship>('/monitoring/relationship', { indicatorId, withIds }),

  productivity: async (): Promise<Productivity | null> => (isDemoMode() ? null : get<Productivity>('/monitoring/productivity')),
  saveOutput: (departmentId: string, period: string, input: { output: number; payroll?: number | null; note?: string }) =>
    put(`/monitoring/outputs/${departmentId}/${period}`, input),
  removeOutput: (departmentId: string, period: string) => del(`/monitoring/outputs/${departmentId}/${period}`),
  setSector: (sector: string | null) => put('/monitoring/sector', { sector }),

  workloadWhatIf: (input: { moves: Array<{ taskId: string; toUserId: string }>; capacity: Record<string, number> }) =>
    post<WorkloadWhatIfResult>('/workload/what-if', input),
};
