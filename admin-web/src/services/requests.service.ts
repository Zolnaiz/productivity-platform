/**
 * API client for requests and decisions (PLAN_V2 M1): /requests (backend operations/approvals.controller.ts).
 * Work for another department is asked for by /tasks itself; this asks for a skill, or for work past the
 * organisation's limit, and lets the approver decide. The demo workspace has nobody else to decide, so it lists none.
 */
import { get, isDemoMode, post, put } from './api';

export type RequestType = 'cross_unit_task' | 'skill' | 'over_limit';
export type ApproverRule = 'target_department_manager' | 'own_department_manager' | 'organization_admin';

export interface ApprovalRequest {
  id: string;
  type: RequestType;
  status: 'submitted' | 'approved' | 'returned' | 'cancelled';
  requesterId: string;
  approverId: string;
  originalApproverId?: string | null;
  payload: Record<string, unknown>;
  subject: string;
  reason: string;
  decisionNote?: string | null;
  decidedAt?: string | null;
  submittedAt: string;
  escalatedAt?: string | null;
}

export interface RequestLists {
  mine: ApprovalRequest[];
  toMe: ApprovalRequest[];
  waitingForMe: number;
}

export const requestsService = {
  list: (): Promise<RequestLists> =>
    isDemoMode() ? Promise.resolve({ mine: [], toMe: [], waitingForMe: 0 }) : get<RequestLists>('/requests'),

  askSkill: (skill: { name: string; level: number; reason?: string }): Promise<ApprovalRequest> =>
    post<ApprovalRequest>('/requests', { type: 'skill', ...skill }),

  askOverLimit: (taskId: string, assigneeId: string, reason?: string): Promise<ApprovalRequest> =>
    post<ApprovalRequest>('/requests', { type: 'over_limit', taskId, assigneeId, reason }),

  approve: (id: string, note?: string): Promise<ApprovalRequest> => post<ApprovalRequest>(`/requests/${id}/approve`, { note }),

  returnRequest: (id: string, note: string): Promise<ApprovalRequest> => post<ApprovalRequest>(`/requests/${id}/return`, { note }),

  cancel: (id: string): Promise<ApprovalRequest> => post<ApprovalRequest>(`/requests/${id}/cancel`),

  matrix: (): Promise<Record<RequestType, ApproverRule>> =>
    isDemoMode()
      ? Promise.resolve({ cross_unit_task: 'target_department_manager', skill: 'own_department_manager', over_limit: 'organization_admin' })
      : get('/requests/matrix'),

  setMatrix: (matrix: Record<RequestType, ApproverRule>) => put<Record<RequestType, ApproverRule>>('/requests/matrix', matrix),
};
