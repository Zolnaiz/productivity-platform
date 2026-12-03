/**
 * A project's plan (PLAN_V2 M2): phases in order, the steps (tasks) inside each phase in order, a step that waits
 * for another to finish, the checklist inside a step, and the project's progress worked out from all of it.
 *
 *   project ─┬─ phase 1 ─┬─ step (a WorkTask with phaseId) ─── checklist items
 *            │           └─ step ──► waits for another step (dependsOnTaskId)
 *            ├─ phase 2 ─ …
 *            └─ (no phase) ─ steps not yet placed
 *
 * Pure functions, no database: ProjectPlanService loads the rows and calls these, OperationsService asks
 * `completionRefusal` before a task is moved to done and `startsNow` after, and project-plan.spec.ts states every
 * rule as a case. The web's demo mode mirrors `planProgress` (admin-web/src/components/projects/plan.ts).
 */

/** The bucket key of steps that belong to no phase yet, in an order request. */
export const NO_PHASE = 'none';

/** A checklist line is a short instruction ("tighten the four bolts"), not a document. */
export const MAX_CHECKLIST_TEXT = 300;
export const MAX_PHASE_NAME = 120;

export interface PlanPhase {
  id: string;
  name?: string;
  position: number;
  dueDate?: string | null;
}

export interface PlanStep {
  id: string;
  phaseId?: string | null;
  position?: number | null;
  status: string;
  dueDate?: string | null;
  dependsOnTaskId?: string | null;
  assigneeId?: string | null;
  projectId?: string | null;
}

export const isDone = (step: Pick<PlanStep, 'status'>) => step.status === 'done';

/** The unfinished step this one waits for, if any. A prerequisite that was deleted no longer holds anyone up. */
export const waitingOn = (step: PlanStep, byId: Map<string, PlanStep>): PlanStep | null => {
  if (!step.dependsOnTaskId || isDone(step)) return null;
  const before = byId.get(step.dependsOnTaskId);
  return before && !isDone(before) ? before : null;
};

const isOverdue = (step: PlanStep, today: string) =>
  !isDone(step) && !!step.dueDate && String(step.dueDate).slice(0, 10) < today;

export type DependencyRefusal = 'self' | 'other_project' | 'cycle';

/**
 * Whether `stepId` may wait for `dependsOnId`. Not itself, only a step of the same project, and never a loop:
 * if the chosen step already (through any chain) waits for this one, neither could ever start.
 */
export const dependencyRefusal = (
  stepId: string,
  dependsOnId: string | null | undefined,
  steps: PlanStep[],
): DependencyRefusal | null => {
  if (!dependsOnId) return null;
  if (dependsOnId === stepId) return 'self';
  const byId = new Map(steps.map((step) => [step.id, step]));
  if (!byId.has(dependsOnId) || !byId.has(stepId)) return 'other_project';
  const seen = new Set<string>();
  for (let cursor: string | null | undefined = dependsOnId; cursor; cursor = byId.get(cursor)?.dependsOnTaskId) {
    if (cursor === stepId) return 'cycle';
    if (seen.has(cursor)) break; // an old loop already in the data: stop walking, it is not this edit's doing
    seen.add(cursor);
  }
  return null;
};

/** The whole order after a drag: every phase in order, and every phase's steps (key NO_PHASE for unplaced). */
export interface PlanOrder {
  phaseIds: string[];
  steps: Record<string, string[]>;
}

const sameSet = (a: string[], b: string[]) => {
  if (a.length !== b.length) return false;
  const left = new Set(a);
  return left.size === a.length && b.every((id) => left.has(id));
};

/**
 * An order is accepted only when it names every phase and every step of the project exactly once. The client
 * always sends the whole plan, so a stale screen (somebody else added a step meanwhile) is refused instead of
 * silently dropping the step it did not know about.
 */
export const orderRefusal = (phases: PlanPhase[], steps: PlanStep[], order: PlanOrder): 'mismatch' | null => {
  if (!Array.isArray(order?.phaseIds) || !order.steps || typeof order.steps !== 'object') return 'mismatch';
  if (!sameSet(order.phaseIds, phases.map((phase) => phase.id))) return 'mismatch';
  const buckets = Object.keys(order.steps);
  if (buckets.some((key) => key !== NO_PHASE && !order.phaseIds.includes(key))) return 'mismatch';
  if (buckets.some((key) => !Array.isArray(order.steps[key]))) return 'mismatch';
  const named = buckets.flatMap((key) => order.steps[key]);
  return sameSet(named, steps.map((step) => step.id)) ? null : 'mismatch';
};

/** The positions an accepted order stands for: phase id → position, step id → its phase and position. */
export const positionsOf = (order: PlanOrder) => ({
  phases: new Map(order.phaseIds.map((id, index) => [id, index])),
  steps: new Map(
    Object.entries(order.steps).flatMap(([key, ids]) =>
      ids.map((id, index) => [id, { phaseId: key === NO_PHASE ? null : key, position: index }] as const),
    ),
  ),
});

/** Where a new phase or step goes: after the last one. */
export const nextPosition = (rows: Array<{ position?: number | null }>) =>
  rows.reduce((max, row) => Math.max(max, (row.position ?? -1) + 1), 0);

export interface StepCounts {
  total: number;
  done: number;
  /** done / total as a whole percent; 0 for an empty phase. */
  percent: number;
  overdue: number;
  /** Not finished and held up by an unfinished prerequisite. */
  waiting: number;
}

const countSteps = (steps: PlanStep[], byId: Map<string, PlanStep>, today: string): StepCounts => {
  const done = steps.filter(isDone).length;
  return {
    total: steps.length,
    done,
    percent: steps.length ? Math.round((done / steps.length) * 100) : 0,
    overdue: steps.filter((step) => isOverdue(step, today)).length,
    waiting: steps.filter((step) => waitingOn(step, byId)).length,
  };
};

export interface PhaseProgress extends StepCounts {
  id: string;
  /** The phase's own date has passed with steps still open. */
  late: boolean;
}

/**
 * Progress = finished steps / all steps, for the project and for each phase (PLAN_V2 M2 "Тооцоо"). Unweighted on
 * purpose: a weight per step is a number someone would have to keep honest, and the count is what the board shows.
 */
export const planProgress = (phases: PlanPhase[], steps: PlanStep[], today: string) => {
  const byId = new Map(steps.map((step) => [step.id, step]));
  const inPhase = (phaseId: string | null) =>
    steps.filter((step) => (phaseId ? step.phaseId === phaseId : !step.phaseId || !phases.some((p) => p.id === step.phaseId)));
  return {
    ...countSteps(steps, byId, today),
    phases: [...phases]
      .sort((a, b) => a.position - b.position)
      .map((phase): PhaseProgress => {
        const counts = countSteps(inPhase(phase.id), byId, today);
        return {
          id: phase.id,
          ...counts,
          late: !!phase.dueDate && String(phase.dueDate).slice(0, 10) < today && counts.done < counts.total,
        };
      }),
    unphased: countSteps(inPhase(null), byId, today),
  };
};

/**
 * The steps that can start now that `finished` is done: those waiting on it and on nothing else unfinished.
 * Their assignees are told (OperationsService), so the next person does not have to watch the board.
 */
export const startsNow = (finished: PlanStep, steps: PlanStep[]): PlanStep[] => {
  const byId = new Map(steps.map((step) => [step.id, step]));
  byId.set(finished.id, { ...finished, status: 'done' });
  return steps.filter(
    (step) => step.dependsOnTaskId === finished.id && !isDone(step) && !waitingOn(step, byId),
  );
};

/**
 * A project may require approved documents before a step counts as finished (Project.requiresApproval). Then the
 * only way to "done" is the reviewer's approval (deliverables.ts), which records the approval before finishing.
 */
export const completionRefusal = (
  project: { requiresApproval?: boolean | null } | null | undefined,
  task: { reviewStatus?: string | null },
  nextStatus: string | undefined,
  statusBefore: string,
): 'approval_required' | null =>
  nextStatus === 'done' && statusBefore !== 'done' && project?.requiresApproval && task.reviewStatus !== 'approved'
    ? 'approval_required'
    : null;

export interface ChecklistLine {
  doneAt?: Date | string | null;
}

export const checklistProgress = (items: ChecklistLine[]) => ({
  total: items.length,
  done: items.filter((item) => !!item.doneAt).length,
});

/** Who may add, tick, reword or remove a step's checklist lines: whoever the step is given to, or a manager. */
export const checklistRefusal = (
  task: { assigneeId?: string | null },
  actor: { id: string; canManageTasks: boolean },
): 'not_yours' | null => (actor.canManageTasks || task.assigneeId === actor.id ? null : 'not_yours');

/** A line's text, trimmed; null when there is nothing left to say or it is too long to be a checklist line. */
export const cleanLine = (text: unknown, max = MAX_CHECKLIST_TEXT): string | null => {
  if (typeof text !== 'string') return null;
  const trimmed = text.trim();
  return trimmed && trimmed.length <= max ? trimmed : null;
};
