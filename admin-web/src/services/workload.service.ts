/**
 * API client for workload (M12): GET /workload (each person's load), GET /workload/preview (what giving one more
 * task would do to each candidate), GET /workload/suggestions (work that could move from the overloaded to the free)
 * and PUT /workload/policy (warn, or refuse past a limit).
 * In the demo workspace the same answer is worked out from the demo tasks by components/workload/workload.ts.
 */
import { get, isDemoMode, put } from './api';
import { operationsService } from './operations.service';
import { localDay } from '../components/progress/progressBoard';
import { AssignmentPreview, PersonWorkload, previewAssignment, workloadByPerson } from '../components/workload/workload';

export interface PreviewRequest {
  assigneeIds: string[];
  dueDate?: string;
  estimatedHours?: number;
  /** The task being reassigned, so its own hours are not counted against its current owner. */
  taskId?: string;
}

export interface MoveSuggestion {
  taskId: string;
  title: string;
  dueDate: string | null;
  fromUserId: string;
  toUserId: string;
  hours: number;
  fromPercent: number;
  toPercent: number;
}

export interface AssignmentPolicy {
  mode: 'warn' | 'limit';
  maxOpen: number;
  maxPercent: number;
}

export const workloadService = {
  /** Unstarted work that could move to somebody with room. The demo workspace has none to suggest. */
  suggestions: async (): Promise<MoveSuggestion[]> => {
    if (isDemoMode()) return [];
    return (await get<{ today: string; moves: MoveSuggestion[] }>('/workload/suggestions')).moves;
  },

  /** The organisation's rule for giving out work. */
  policy: async (): Promise<AssignmentPolicy> => {
    if (isDemoMode()) return { mode: 'warn', maxOpen: 5, maxPercent: 120 };
    return (await get<{ policy: AssignmentPolicy }>('/workload')).policy;
  },

  setPolicy: (policy: AssignmentPolicy): Promise<AssignmentPolicy> =>
    isDemoMode() ? Promise.resolve(policy) : put<AssignmentPolicy>('/workload/policy', policy),

  /** Everybody with open work, most loaded first: GET /workload (workload:read). */
  team: async (): Promise<PersonWorkload[]> => {
    if (isDemoMode()) return workloadByPerson(await operationsService.getTasks(), localDay(new Date()));
    return (await get<{ today: string; people: PersonWorkload[] }>('/workload')).people;
  },

  preview: async (request: PreviewRequest): Promise<AssignmentPreview[]> => {
    if (isDemoMode()) {
      const tasks = (await operationsService.getTasks()).filter((task) => task.id !== request.taskId);
      return previewAssignment(
        tasks,
        request.assigneeIds,
        { dueDate: request.dueDate, estimatedHours: request.estimatedHours, status: 'todo' },
        localDay(new Date()),
      );
    }
    const query = new URLSearchParams();
    if (request.assigneeIds.length) query.set('assigneeIds', request.assigneeIds.join(','));
    if (request.dueDate) query.set('dueDate', request.dueDate);
    if (request.estimatedHours !== undefined) query.set('estimatedHours', String(request.estimatedHours));
    if (request.taskId) query.set('taskId', request.taskId);
    const answer = await get<{ today: string; candidates: AssignmentPreview[] }>(`/workload/preview?${query}`);
    return answer.candidates;
  },
};
