/**
 * Requests and who approves them (PLAN_V2 M1 approval matrix, §2 reminders and escalation). One mechanism for every
 * "somebody asks, somebody else decides":
 *
 *   cross_unit_task   a manager gives work to a person of another department  → that department's manager
 *   skill             a person asks for a skill level on their own profile    → their own department's manager
 *   over_limit        work past the organisation's limit (workload.ts)        → an organisation administrator
 *   job_grade         a position's proposed grade (jobs.ts)                   → an organisation administrator
 *   promotion         a person meets their target position (career.ts)        → an organisation administrator
 *   credit_spend      spending development credits (development.ts)           → their own department's manager
 *   org_change        a draft of the organisation map: people moved           → an organisation administrator
 *
 *   submitted ─ approve ─► approved   (the change is made then, by the approver: approvals.service.ts)
 *       │└──── return (with a reason) ─► returned
 *       └───── cancel (the requester) ─► cancelled
 *
 * A type may also have one earlier step (organization.settings.approvalSteps; none by default): somebody recommends
 * before the matrix's approver decides - a department manager before an administrator promotes (M7), or a reviewer
 * before a grade is set (M5's commission). The request then waits for each in turn; approving the first passes it on,
 * returning at any step returns it, and somebody who already approved is not asked again.
 *
 * Who approves comes from the organisation's matrix (organization.settings.approvals, else DEFAULT_MATRIX). Nobody
 * approves their own request; an approver who is away (a weekly capacity of 0 in their profile, i.e. on leave) or
 * missing is replaced by an organisation administrator, the level above. A request left unanswered is reminded
 * after REMIND_AFTER_DAYS and moved up to an administrator after ESCALATE_AFTER_DAYS.
 *
 * Pure functions; ApprovalsService loads and saves; approvals.spec.ts states the rules.
 */

export type RequestType = 'cross_unit_task' | 'skill' | 'over_limit' | 'job_grade' | 'promotion' | 'credit_spend' | 'org_change';
export const REQUEST_TYPES: RequestType[] = ['cross_unit_task', 'skill', 'over_limit', 'job_grade', 'promotion', 'credit_spend', 'org_change'];
export type RequestStatus = 'submitted' | 'approved' | 'returned' | 'cancelled';

/** Who decides, as a rule the organisation can change per request type. */
export type ApproverRule = 'target_department_manager' | 'own_department_manager' | 'organization_admin';
export const APPROVER_RULES: ApproverRule[] = ['target_department_manager', 'own_department_manager', 'organization_admin'];

export const DEFAULT_MATRIX: Record<RequestType, ApproverRule> = {
  cross_unit_task: 'target_department_manager',
  skill: 'own_department_manager',
  over_limit: 'organization_admin',
  job_grade: 'organization_admin',
  promotion: 'organization_admin',
  credit_spend: 'own_department_manager',
  org_change: 'organization_admin',
};

/** The earlier step of each type, if any: by default none, so a request goes straight to the matrix's approver. */
export const DEFAULT_STEPS: Record<RequestType, ApproverRule | null> = {
  cross_unit_task: null,
  skill: null,
  over_limit: null,
  job_grade: null,
  promotion: null,
  credit_spend: null,
  org_change: null,
};

/** The earlier steps from organization.settings.approvalSteps; anything that is not a rule means none. */
export const stepsFrom = (settings: Record<string, unknown> | null | undefined): Record<RequestType, ApproverRule | null> => {
  const raw = (settings?.approvalSteps ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    REQUEST_TYPES.map((type) => [type, APPROVER_RULES.includes(raw[type] as ApproverRule) ? (raw[type] as ApproverRule) : null]),
  ) as Record<RequestType, ApproverRule | null>;
};

/** Who decides a type, in order: the earlier step if there is one, then the matrix's approver. */
export const chainFor = (
  type: RequestType,
  matrix: Record<RequestType, ApproverRule>,
  steps: Record<RequestType, ApproverRule | null>,
): ApproverRule[] => (steps[type] ? [steps[type]!, matrix[type]] : [matrix[type]]);

/** A request's place in its chain; a row made before chains existed has none and is on its only (last) step. */
export const isLastStep = (request: { chain?: string[] | null; stage?: number | null }) =>
  (request.stage ?? 0) >= (request.chain?.length ?? 1) - 1;

/** The most people one map draft may move. */
export const MAX_DRAFT_MOVES = 50;

export interface DraftMove {
  userId: string;
  /** Where to: a team (its department follows), a department without a team, or neither (unplaced). */
  departmentId: string | null;
  teamId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idOrNull = (value: unknown) => (typeof value === 'string' && UUID.test(value) ? value : null);

/**
 * The moves of a map draft as sent; one per person, the last drafted winning. Null when it is not a draft: empty,
 * too long, or a person or place that is not an id. (Whether they belong to the organisation is the service's check.)
 */
export const cleanMoves = (input: unknown): DraftMove[] | null => {
  if (!Array.isArray(input) || !input.length || input.length > MAX_DRAFT_MOVES) return null;
  const moves = new Map<string, DraftMove>();
  for (const raw of input) {
    const row = (raw ?? {}) as Record<string, unknown>;
    const userId = idOrNull(row.userId);
    if (!userId) return null;
    if ((row.teamId && !idOrNull(row.teamId)) || (row.departmentId && !idOrNull(row.departmentId))) return null;
    const teamId = idOrNull(row.teamId);
    moves.delete(userId);
    moves.set(userId, { userId, departmentId: teamId ? null : idOrNull(row.departmentId), teamId });
  }
  return [...moves.values()];
};

export const REMIND_AFTER_DAYS = 2;
export const ESCALATE_AFTER_DAYS = 4;
export const MIN_RETURN_NOTE = 3;

/** The matrix from organization.settings.approvals; an unknown rule keeps the default for its type. */
export const matrixFrom = (settings: Record<string, unknown> | null | undefined): Record<RequestType, ApproverRule> => {
  const raw = (settings?.approvals ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    REQUEST_TYPES.map((type) => [
      type,
      APPROVER_RULES.includes(raw[type] as ApproverRule) ? (raw[type] as ApproverRule) : DEFAULT_MATRIX[type],
    ]),
  ) as Record<RequestType, ApproverRule>;
};

/** What the rules need to know about the organisation. */
export interface Organisation {
  departments: Array<{ id: string; managerId?: string | null }>;
  people: Array<{ id: string; departmentId?: string | null; role?: string; isActive?: boolean }>;
  /** Active organisation administrators, in a stable order. */
  admins: string[];
  /** People on leave this week (capacity 0): they cannot decide. */
  away: Set<string>;
}

const managerOf = (userId: string | null | undefined, org: Organisation) => {
  const departmentId = org.people.find((person) => person.id === userId)?.departmentId;
  return org.departments.find((department) => department.id === departmentId)?.managerId ?? null;
};

const canDecide = (id: string | null | undefined, requesterId: string, org: Organisation): id is string =>
  !!id && id !== requesterId && !org.away.has(id) && org.people.some((person) => person.id === id && person.isActive !== false);

/**
 * Who decides a request: the matrix's choice, or - when that is the requester, away, or nobody - the first
 * administrator who is not the requester. `substitute` says the first choice was passed over, so the screen can
 * say why somebody else is deciding. Null when nobody can (an organisation with no other administrator).
 */
export const resolveApprover = (
  rule: ApproverRule,
  context: { requesterId: string; targetUserId?: string | null },
  org: Organisation,
): { approverId: string; substitute: boolean } | null => {
  const first =
    rule === 'target_department_manager'
      ? managerOf(context.targetUserId, org)
      : rule === 'own_department_manager'
        ? managerOf(context.requesterId, org)
        : null;
  if (canDecide(first, context.requesterId, org)) return { approverId: first, substitute: false };
  const admin = org.admins.find((id) => canDecide(id, context.requesterId, org));
  return admin ? { approverId: admin, substitute: rule !== 'organization_admin' } : null;
};

/**
 * Whether giving work to `assigneeId` crosses into another department, so it must be asked for: the assignee sits in
 * a department with a manager, and that department is neither the actor's own nor one they manage. Administrators
 * (who shape the organisation) and work for oneself or for somebody without a department never need a request.
 */
export const crossesUnits = (
  actor: { id: string; isAdmin: boolean },
  assigneeId: string | null | undefined,
  org: Pick<Organisation, 'departments' | 'people'>,
): boolean => {
  if (actor.isAdmin || !assigneeId || assigneeId === actor.id) return false;
  const target = org.people.find((person) => person.id === assigneeId)?.departmentId;
  if (!target) return false;
  const department = org.departments.find((row) => row.id === target);
  if (!department?.managerId) return false;
  const own = org.people.find((person) => person.id === actor.id)?.departmentId;
  const managed = org.departments.filter((row) => row.managerId === actor.id).map((row) => row.id);
  return target !== own && !managed.includes(target);
};

export interface RequestLike {
  requesterId: string;
  approverId: string;
  status: string;
}

export type DecisionRefusal = 'not_yours' | 'wrong_state' | 'self' | 'note_required';

/** Approving or returning: only the approver, only once, never one's own; a return says why. */
export const decisionRefusal = (
  request: RequestLike,
  actorId: string,
  decision: 'approve' | 'return',
  note?: string | null,
): DecisionRefusal | null => {
  if (request.requesterId === actorId) return 'self';
  if (request.approverId !== actorId) return 'not_yours';
  if (request.status !== 'submitted') return 'wrong_state';
  if (decision === 'return' && (note ?? '').trim().length < MIN_RETURN_NOTE) return 'note_required';
  return null;
};

/** Cancelling: only the requester, while it waits. */
export const cancelRefusal = (request: RequestLike, actorId: string): DecisionRefusal | null => {
  if (request.requesterId !== actorId) return 'not_yours';
  return request.status === 'submitted' ? null : 'wrong_state';
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * What the daily round does with one waiting request: nothing, remind the approver once, or move it up to an
 * administrator (once; an administrator's request is not moved again).
 */
export const followUp = (
  request: RequestLike & {
    submittedAt: Date | string;
    /** When the current step began, for a request passed on from an earlier step. */
    stageStartedAt?: Date | string | null;
    remindedAt?: Date | string | null;
    escalatedAt?: Date | string | null;
  },
  now: Date,
): 'remind' | 'escalate' | null => {
  if (request.status !== 'submitted') return null;
  const waited = (now.getTime() - new Date(request.stageStartedAt ?? request.submittedAt).getTime()) / DAY_MS;
  if (waited >= ESCALATE_AFTER_DAYS && !request.escalatedAt) return 'escalate';
  if (waited >= REMIND_AFTER_DAYS && !request.remindedAt) return 'remind';
  return null;
};

/** A skill asked for: a name and a level 1-5, or null. */
export const cleanSkillRequest = (input: unknown): { name: string; level: number } | null => {
  const raw = (input ?? {}) as Record<string, unknown>;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
  const level = Math.round(Number(raw.level));
  return name && level >= 1 && level <= 5 ? { name, level } : null;
};
