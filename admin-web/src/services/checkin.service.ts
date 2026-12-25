/**
 * API client for weekly check-ins, plus week helpers (mondayOf, addDays).
 */
import { get, isDemoMode, post, put } from './api';

export interface WeeklyCheckin {
  id?: string;
  userId: string;
  /** The Monday the week starts on, YYYY-MM-DD. */
  week: string;
  progress: string;
  plans: string;
  problems: string;
  /** 1 (bad) … 5 (good), only if the person wants to say; seen by them and, if shared, their manager. */
  feeling?: number | null;
  shareFeeling?: boolean;
  updatedAt?: string;
}

const demoKey = 'productivity-demo-checkins';

const readDemo = (): WeeklyCheckin[] => {
  try {
    return JSON.parse(localStorage.getItem(demoKey) || '[]') as WeeklyCheckin[];
  } catch {
    return [];
  }
};

const writeDemo = (items: WeeklyCheckin[]) => {
  try {
    localStorage.setItem(demoKey, JSON.stringify(items));
  } catch {
    // Nothing kept in a private window; the page still shows it.
  }
};

/** The Monday of the week a calendar day falls in. */
export const mondayOf = (day: string) => {
  const [year, month, date] = day.split('-').map(Number);
  const at = new Date(Date.UTC(year, month - 1, date));
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
  return at.toISOString().slice(0, 10);
};

export const addDays = (day: string, days: number) => {
  const [year, month, date] = day.split('-').map(Number);
  const at = new Date(Date.UTC(year, month - 1, date + days));
  return at.toISOString().slice(0, 10);
};

export const checkinService = {
  getMine: async (week: string): Promise<WeeklyCheckin | null> => {
    if (isDemoMode()) return readDemo().find((item) => item.userId === 'u1' && item.week === mondayOf(week)) ?? null;
    return get<WeeklyCheckin | null>('/checkins/mine', { week });
  },

  saveMine: async (
    checkin: Pick<WeeklyCheckin, 'week' | 'progress' | 'plans' | 'problems'> & Partial<Pick<WeeklyCheckin, 'feeling' | 'shareFeeling'>>,
  ): Promise<WeeklyCheckin> => {
    if (!isDemoMode()) return put<WeeklyCheckin>('/checkins/mine', checkin);
    const saved: WeeklyCheckin = { ...checkin, week: mondayOf(checkin.week), userId: 'u1', updatedAt: new Date().toISOString() };
    writeDemo([...readDemo().filter((item) => !(item.userId === 'u1' && item.week === saved.week)), saved]);
    return saved;
  },

  /** Asks everybody who has not written the week's to do so; the demo has nobody to tell. */
  remind: async (week: string): Promise<{ week: string; reminded: number }> =>
    isDemoMode() ? { week: mondayOf(week), reminded: 0 } : post<{ week: string; reminded: number }>('/checkins/remind', { week }),

  getTeam: async (week: string): Promise<WeeklyCheckin[]> => {
    if (isDemoMode()) return readDemo().filter((item) => item.week === mondayOf(week));
    return get<WeeklyCheckin[]>('/checkins', { week });
  },
};
