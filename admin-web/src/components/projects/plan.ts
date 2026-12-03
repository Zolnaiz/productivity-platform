/**
 * The rules of a project's plan, for the demo workspace and for laying out the page: the same as the server's
 * backend/src/operations/project-plan.ts (which decides for real). Kept small and pure so the two can be compared
 * line by line; plan.test.ts runs the same cases.
 */

export const NO_PHASE = 'none';

export interface PlanPhase {
  id: string;
  name: string;
  position: number;
  dueDate?: string | null;
  createdBy?: string;
  updatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface PlanStepLike {
  id: string;
  phaseId?: string | null;
  position?: number | null;
  status: string;
  dueDate?: string | null;
  dependsOnTaskId?: string | null;
}

export interface StepCounts {
  total: number;
  done: number;
  percent: number;
  overdue: number;
  waiting: number;
}

export interface PlanProgress extends StepCounts {
  phases: Array<StepCounts & { id: string; late: boolean }>;
  unphased: StepCounts;
}

export interface PlanOrder {
  phaseIds: string[];
  steps: Record<string, string[]>;
}

const isDone = (step: PlanStepLike) => step.status === 'done';

export const waitingOn = <T extends PlanStepLike>(step: T, byId: Map<string, T>): T | null => {
  if (!step.dependsOnTaskId || isDone(step)) return null;
  const before = byId.get(step.dependsOnTaskId);
  return before && !isDone(before) ? before : null;
};

/** Whether `stepId` may wait for `dependsOnId`: not itself, same project, no loop. */
export const dependencyAllowed = (stepId: string, dependsOnId: string | null, steps: PlanStepLike[]) => {
  if (!dependsOnId) return true;
  if (dependsOnId === stepId) return false;
  const byId = new Map(steps.map((step) => [step.id, step]));
  if (!byId.has(dependsOnId)) return false;
  const seen = new Set<string>();
  for (let cursor: string | null | undefined = dependsOnId; cursor; cursor = byId.get(cursor)?.dependsOnTaskId) {
    if (cursor === stepId) return false;
    if (seen.has(cursor)) break;
    seen.add(cursor);
  }
  return true;
};

export const nextPosition = (rows: Array<{ position?: number | null }>) =>
  rows.reduce((max, row) => Math.max(max, (row.position ?? -1) + 1), 0);

const countSteps = (steps: PlanStepLike[], byId: Map<string, PlanStepLike>, today: string): StepCounts => {
  const done = steps.filter(isDone).length;
  return {
    total: steps.length,
    done,
    percent: steps.length ? Math.round((done / steps.length) * 100) : 0,
    overdue: steps.filter((step) => !isDone(step) && !!step.dueDate && step.dueDate.slice(0, 10) < today).length,
    waiting: steps.filter((step) => waitingOn(step, byId)).length,
  };
};

export const planProgress = (phases: PlanPhase[], steps: PlanStepLike[], today: string): PlanProgress => {
  const byId = new Map(steps.map((step) => [step.id, step]));
  const known = new Set(phases.map((phase) => phase.id));
  return {
    ...countSteps(steps, byId, today),
    phases: [...phases]
      .sort((a, b) => a.position - b.position)
      .map((phase) => {
        const counts = countSteps(steps.filter((step) => step.phaseId === phase.id), byId, today);
        return {
          id: phase.id,
          ...counts,
          late: !!phase.dueDate && phase.dueDate.slice(0, 10) < today && counts.done < counts.total,
        };
      }),
    unphased: countSteps(steps.filter((step) => !step.phaseId || !known.has(step.phaseId)), byId, today),
  };
};

/** The bucket a step is drawn in: its phase, or NO_PHASE when it has none (or its phase is gone). */
export const bucketOf = (step: PlanStepLike, phases: PlanPhase[]) =>
  step.phaseId && phases.some((phase) => phase.id === step.phaseId) ? step.phaseId : NO_PHASE;

/** The whole order as drawn, ready to send after a change. */
export const orderOf = (phases: PlanPhase[], steps: PlanStepLike[]): PlanOrder => {
  const phaseIds = [...phases].sort((a, b) => a.position - b.position).map((phase) => phase.id);
  const buckets: Record<string, string[]> = Object.fromEntries([...phaseIds, NO_PHASE].map((id) => [id, []]));
  [...steps]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .forEach((step) => buckets[bucketOf(step, phases)].push(step.id));
  return { phaseIds, steps: buckets };
};

/**
 * The order after dropping `stepId` into `bucket` before `beforeId` (or at the end). Used by drag and drop and by
 * the up/down buttons, so both produce the same request.
 */
export const moveStep = (order: PlanOrder, stepId: string, bucket: string, beforeId: string | null): PlanOrder => {
  const steps = Object.fromEntries(
    Object.entries(order.steps).map(([key, ids]) => [key, ids.filter((id) => id !== stepId)]),
  );
  const target = [...(steps[bucket] ?? [])];
  const at = beforeId ? target.indexOf(beforeId) : -1;
  target.splice(at < 0 ? target.length : at, 0, stepId);
  return { phaseIds: order.phaseIds, steps: { ...steps, [bucket]: target } };
};

/** The order with one phase moved one place up (-1) or down (+1). */
export const movePhase = (order: PlanOrder, phaseId: string, by: -1 | 1): PlanOrder => {
  const ids = [...order.phaseIds];
  const from = ids.indexOf(phaseId);
  const to = from + by;
  if (from < 0 || to < 0 || to >= ids.length) return order;
  [ids[from], ids[to]] = [ids[to], ids[from]];
  return { ...order, phaseIds: ids };
};
