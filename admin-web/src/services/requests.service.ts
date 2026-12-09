/**
 * API client for requests and decisions (PLAN_V2 M1): /requests (backend operations/approvals.controller.ts).
 * Work for another department is asked for by /tasks itself; this asks for a skill, or for work past the
 * organisation's limit, and lets the approver decide. The demo workspace has nobody else to decide, so it lists none.
 */
import { get, isDemoMode, post, put } from './api';

export type RequestType = 'cross_unit_task' | 'skill' | 'over_limit' | 'job_grade' | 'promotion' | 'credit_spend' | 'org_change';
export type ApproverRule = 'target_department_manager' | 'own_department_manager' | 'organization_admin';
/** What an earlier step may be: one approver by rule, or the organisation's committee (backend approvals.ts). */
export type StepRule = ApproverRule | 'committee';

/** One committee member's vote at the current step. */
export interface CommitteeVote {
  userId: string;
  vote: 'approve' | 'return';
  note: string | null;
  at: string;
}

export interface CommitteeMember {
  id: string;
  name: string;
  active: boolean;
}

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
  decidedBy?: string | null;
  submittedAt: string;
  escalatedAt?: string | null;
  /** Who decides, step by step (backend approvals.ts chainFor); one step unless the organisation set an earlier one. */
  chain?: StepRule[];
  /** The step it waits at, from 0. */
  stage?: number;
  /** Each step's approval so far. */
  trail?: Array<{ approverId: string; decidedAt: string; note: string | null }>;
  /** While it waits at a committee step: the members deciding it, and their votes so far. */
  committee?: string[];
  votes?: CommitteeVote[];
}

/** Approvals a committee of `members` needs: more than half (backend approvals.ts majority). */
export const committeeMajority = (members: number) => Math.floor(members / 2) + 1;

/** The earlier step of each type, or null for none. */
export type StepRules = Record<RequestType, StepRule | null>;

export interface RequestLists {
  mine: ApprovalRequest[];
  toMe: ApprovalRequest[];
  waitingForMe: number;
}

/** Who decides each request in the demo workspace: the server's default (backend operations/approvals.ts DEFAULT_MATRIX). */
const DEMO_MATRIX: Record<RequestType, ApproverRule> = {
  cross_unit_task: 'target_department_manager',
  skill: 'own_department_manager',
  over_limit: 'organization_admin',
  job_grade: 'organization_admin',
  promotion: 'organization_admin',
  credit_spend: 'own_department_manager',
  org_change: 'organization_admin',
};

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
      ? Promise.resolve(DEMO_MATRIX)
      : get('/requests/matrix'),

  setMatrix: (matrix: Record<RequestType, ApproverRule>) => put<Record<RequestType, ApproverRule>>('/requests/matrix', matrix),

  /** The earlier step (a recommendation) of each type; the demo workspace has none. */
  steps: (): Promise<StepRules> =>
    isDemoMode() ? Promise.resolve(Object.fromEntries(Object.keys(DEMO_MATRIX).map((type) => [type, null])) as StepRules) : get('/requests/steps'),

  setSteps: (steps: StepRules) => put<StepRules>('/requests/steps', steps),

  /** The committee's members; the demo workspace has none. */
  committee: (): Promise<{ members: CommitteeMember[] }> =>
    isDemoMode() ? Promise.resolve({ members: [] }) : get('/requests/committee'),

  setCommittee: (members: string[]) => put<{ members: CommitteeMember[] }>('/requests/committee', { members }),
};
