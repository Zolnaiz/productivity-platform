/**
 * API client for K5, time spent preparing the monthly report (backend operations/report-prep.ts):
 * GET/PUT /operations/report-prep and DELETE /operations/report-prep/:id. The demo workspace has no server, so
 * there the times live in this page only.
 */
import { del, get, isDemoMode, localId, put } from './api';

export type PrepMethod = 'manual' | 'system';

export interface PrepTime {
  id: string;
  period: string;
  method: PrepMethod;
  minutes: number;
  note: string;
}

export interface MethodFigure {
  count: number;
  mean: number | null;
  median: number | null;
}

export interface PrepOverview {
  summary: { manual: MethodFigure; system: MethodFigure; reduction: number | null };
  mine: PrepTime[];
}

let demoTimes: PrepTime[] = [];

const round1 = (value: number) => Math.round(value * 10) / 10;

/** The same arithmetic as the server's summarizePrep, for the demo workspace only. */
const demoOverview = (): PrepOverview => {
  const figure = (method: PrepMethod): MethodFigure => {
    const minutes = demoTimes
      .filter((row) => row.method === method)
      .map((row) => row.minutes)
      .sort((a, b) => a - b);
    if (!minutes.length) return { count: 0, mean: null, median: null };
    const middle = Math.floor(minutes.length / 2);
    const median = minutes.length % 2 ? minutes[middle] : (minutes[middle - 1] + minutes[middle]) / 2;
    return { count: minutes.length, mean: round1(minutes.reduce((a, b) => a + b, 0) / minutes.length), median: round1(median) };
  };
  const manual = figure('manual');
  const system = figure('system');
  const reduction = manual.mean && system.mean !== null ? round1(((manual.mean - system.mean) / manual.mean) * 100) : null;
  return { summary: { manual, system, reduction }, mine: demoTimes };
};

export const reportPrepService = {
  overview: async (): Promise<PrepOverview> => (isDemoMode() ? demoOverview() : get<PrepOverview>('/operations/report-prep')),

  /** Records (or replaces) my time for one month and method. */
  save: async (body: { period: string; method: PrepMethod; minutes: number; note?: string }): Promise<PrepTime> => {
    if (!isDemoMode()) return put<PrepTime>('/operations/report-prep', body);
    const time: PrepTime = { id: localId('prep'), note: '', ...body };
    demoTimes = [...demoTimes.filter((row) => !(row.period === body.period && row.method === body.method)), time];
    return time;
  },

  remove: async (id: string): Promise<void> => {
    if (isDemoMode()) {
      demoTimes = demoTimes.filter((row) => row.id !== id);
      return;
    }
    await del(`/operations/report-prep/${id}`);
  },
};
