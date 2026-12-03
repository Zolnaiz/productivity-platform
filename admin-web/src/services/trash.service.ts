/**
 * API client for the 30-day trash (PLAN_V2 M2; backend operations/trash.controller.ts): what was deleted in the last
 * 30 days, and bringing a project or task back. The demo workspace deletes for good, so it has no trash
 * (`trashAvailable`).
 */
import { api, isDemoMode, unwrapApiResponse } from './api';

export interface TrashItem {
  kind: 'project' | 'task';
  id: string;
  name: string;
  deletedAt: string;
  daysLeft: number;
  projectId: string | null;
  projectName: string | null;
  /** A task whose project is in the trash too comes back after it. */
  waitsForProject: boolean;
}

const send = async <T>(request: Promise<{ data: T | { data: T } }>): Promise<T> => unwrapApiResponse((await request).data);

export const trashService = {
  trashAvailable: (): boolean => !isDemoMode(),

  list: (): Promise<TrashItem[]> => send(api.get('/trash')),

  restore: (item: Pick<TrashItem, 'kind' | 'id'>): Promise<{ restored: boolean }> =>
    send(api.post(`/trash/${item.kind === 'project' ? 'projects' : 'tasks'}/${item.id}/restore`)),
};
