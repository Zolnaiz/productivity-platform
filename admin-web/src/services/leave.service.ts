/**
 * API client for leave (PLAN_V2 M12): GET/POST /leave and DELETE /leave/:id (backend operations/leave.controller.ts).
 * Leave lowers the person's hours in the workload week on the server; this only records and lists it. The demo
 * workspace has no server, so there the entries live in this page only.
 */
import { del, get, isDemoMode, localId, post } from './api';

/** `away` is what a planner sees of somebody else's leave: that they are away, not why. */
export type LeaveKind = 'vacation' | 'sick' | 'training' | 'other' | 'away';

export interface LeaveEntry {
  id: string;
  userId: string;
  startsOn: string;
  endsOn: string;
  kind: LeaveKind;
  note: string;
  createdBy: string;
}

export interface NewLeave {
  userId?: string;
  startsOn: string;
  endsOn: string;
  kind: Exclude<LeaveKind, 'away'>;
  note?: string;
}

let demoEntries: LeaveEntry[] = [];

export const leaveService = {
  /** Leave from `from` for about two months: mine when no `userId`, one person's, or `all` for planners. */
  list: async (query: { userId?: string; from?: string; to?: string } = {}): Promise<LeaveEntry[]> => {
    if (isDemoMode()) return demoEntries.filter((entry) => !query.userId || query.userId === 'all' || entry.userId === query.userId);
    const { entries } = await get<{ entries: LeaveEntry[] }>('/leave', query);
    return entries;
  },

  create: async (body: NewLeave): Promise<LeaveEntry> => {
    if (!isDemoMode()) return post<LeaveEntry>('/leave', body);
    const entry: LeaveEntry = { id: localId('leave'), userId: body.userId ?? 'demo', note: '', createdBy: 'demo', ...body };
    demoEntries = [...demoEntries, entry];
    return entry;
  },

  remove: async (id: string): Promise<void> => {
    if (isDemoMode()) {
      demoEntries = demoEntries.filter((entry) => entry.id !== id);
      return;
    }
    await del(`/leave/${id}`);
  },
};
