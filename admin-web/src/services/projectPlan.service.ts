/**
 * API client for a project's plan and a step's checklist (PLAN_V2 M2): /projects/:id/plan, /projects/:id/phases,
 * /projects/:id/steps/:taskId and /tasks/:id/checklist (backend operations/project-plan.controller.ts).
 *
 * In the demo workspace the phases, each step's place and the checklists are kept in this browser beside the
 * demo tasks, and the plan is worked out with the same rules (components/projects/plan.ts), so the page can be
 * shown without a server. Who may change what is decided only by the server.
 */
import { NO_PHASE, nextPosition, PlanOrder, PlanPhase, PlanProgress, planProgress, waitingOn } from '../components/projects/plan';
import { localDay } from '../utils/localDay';
import { api, isDemoMode, unwrapApiResponse } from './api';
import { operationsService } from './operations.service';
import { WorkTask } from '../types/operations.types';

export interface PlanStep extends WorkTask {
  /** The unfinished step this one waits for, if any. */
  waitingOn: string | null;
  checklist: { total: number; done: number };
}

export interface ProjectPlan {
  project: { id: string; name: string; requiresApproval: boolean; dueDate: string | null };
  today: string;
  phases: PlanPhase[];
  steps: PlanStep[];
  progress: PlanProgress;
}

export interface ChecklistLine {
  id: string;
  taskId: string;
  text: string;
  position: number;
  doneAt: string | null;
  doneBy: string | null;
  createdBy: string;
  updatedBy?: string | null;
  createdAt?: string;
}

// ── Demo workspace: everything in one localStorage entry ───────────────────

interface DemoPlan {
  phases: Record<string, PlanPhase[]>; // by project
  places: Record<string, { phaseId: string | null; position: number; dependsOnTaskId: string | null }>; // by task
  checklists: Record<string, ChecklistLine[]>; // by task
}

const demoKey = 'productivity-demo-plan';
// The demo workspace signs everybody in as its owner, u1 (people.service demo members).
const demoUser = 'u1';

const readDemo = (): DemoPlan => {
  try {
    return { phases: {}, places: {}, checklists: {}, ...JSON.parse(localStorage.getItem(demoKey) || '{}') };
  } catch {
    return { phases: {}, places: {}, checklists: {} };
  }
};

const writeDemo = (plan: DemoPlan) => {
  try {
    localStorage.setItem(demoKey, JSON.stringify(plan));
  } catch {
    // A private window keeps nothing; the page still works for the visit.
  }
};

const demoId = () => `demo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

const demoPlan = async (projectId: string): Promise<ProjectPlan> => {
  const store = readDemo();
  const [projects, tasks] = await Promise.all([operationsService.getProjects(), operationsService.getTasks()]);
  const project = projects.find((candidate) => candidate.id === projectId);
  const phases = [...(store.phases[projectId] ?? [])].sort((a, b) => a.position - b.position);
  const steps = tasks
    .filter((task) => task.projectId === projectId)
    .map((task) => ({ ...task, ...(store.places[task.id] ?? {}) }));
  const byId = new Map(steps.map((step) => [step.id, step]));
  const today = localDay();
  return {
    project: {
      id: projectId,
      name: project?.name ?? '',
      requiresApproval: !!project?.requiresApproval,
      dueDate: project?.dueDate ?? null,
    },
    today,
    phases,
    steps: steps
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((step) => {
        const lines = store.checklists[step.id] ?? [];
        return {
          ...step,
          waitingOn: waitingOn(step, byId)?.id ?? null,
          checklist: { total: lines.length, done: lines.filter((line) => line.doneAt).length },
        };
      }),
    progress: planProgress(phases, steps, today),
  };
};

const demoChange = async (projectId: string, change: (store: DemoPlan) => void) => {
  const store = readDemo();
  change(store);
  writeDemo(store);
  return demoPlan(projectId);
};

const demoLines = (taskId: string, change?: (lines: ChecklistLine[]) => ChecklistLine[]) => {
  const store = readDemo();
  const lines = store.checklists[taskId] ?? [];
  if (change) {
    store.checklists[taskId] = change(lines);
    writeDemo(store);
  }
  return Promise.resolve([...(store.checklists[taskId] ?? [])].sort((a, b) => a.position - b.position));
};

// ── The client ─────────────────────────────────────────────────────────────

const send = async <T>(request: Promise<{ data: T | { data: T } }>): Promise<T> => unwrapApiResponse((await request).data);

export const projectPlanService = {
  plan: (projectId: string): Promise<ProjectPlan> =>
    isDemoMode() ? demoPlan(projectId) : send(api.get(`/projects/${projectId}/plan`)),

  addPhase: (projectId: string, phase: { name: string; dueDate?: string | null }): Promise<ProjectPlan> =>
    isDemoMode()
      ? demoChange(projectId, (store) => {
          const phases = store.phases[projectId] ?? [];
          store.phases[projectId] = [
            ...phases,
            { id: demoId(), name: phase.name.trim(), dueDate: phase.dueDate || null, position: nextPosition(phases), createdBy: demoUser },
          ];
        })
      : send(api.post(`/projects/${projectId}/phases`, phase)),

  updatePhase: (projectId: string, phaseId: string, change: { name?: string; dueDate?: string | null }): Promise<ProjectPlan> =>
    isDemoMode()
      ? demoChange(projectId, (store) => {
          store.phases[projectId] = (store.phases[projectId] ?? []).map((phase) =>
            phase.id === phaseId ? { ...phase, ...change, updatedBy: demoUser } : phase,
          );
        })
      : send(api.patch(`/projects/${projectId}/phases/${phaseId}`, change)),

  /** Removes a phase; its steps stay in the project without one. */
  removePhase: (projectId: string, phaseId: string): Promise<ProjectPlan> =>
    isDemoMode()
      ? demoChange(projectId, (store) => {
          store.phases[projectId] = (store.phases[projectId] ?? []).filter((phase) => phase.id !== phaseId);
          Object.values(store.places).forEach((place) => {
            if (place.phaseId === phaseId) place.phaseId = null;
          });
        })
      : send(api.delete(`/projects/${projectId}/phases/${phaseId}`)),

  reorder: (projectId: string, order: PlanOrder): Promise<ProjectPlan> =>
    isDemoMode()
      ? demoChange(projectId, (store) => {
          store.phases[projectId] = (store.phases[projectId] ?? []).map((phase) => ({
            ...phase,
            position: order.phaseIds.indexOf(phase.id),
          }));
          Object.entries(order.steps).forEach(([bucket, ids]) =>
            ids.forEach((id, position) => {
              store.places[id] = {
                dependsOnTaskId: store.places[id]?.dependsOnTaskId ?? null,
                phaseId: bucket === NO_PHASE ? null : bucket,
                position,
              };
            }),
          );
        })
      : send(api.put(`/projects/${projectId}/plan/order`, order)),

  placeStep: (
    projectId: string,
    taskId: string,
    placement: { phaseId?: string | null; dependsOnTaskId?: string | null },
  ): Promise<ProjectPlan> =>
    isDemoMode()
      ? demoChange(projectId, (store) => {
          const current = store.places[taskId] ?? { phaseId: null, position: 0, dependsOnTaskId: null };
          store.places[taskId] = {
            ...current,
            ...(placement.phaseId !== undefined ? { phaseId: placement.phaseId, position: Date.now() } : {}),
            ...(placement.dependsOnTaskId !== undefined ? { dependsOnTaskId: placement.dependsOnTaskId } : {}),
          };
        })
      : send(api.patch(`/projects/${projectId}/steps/${taskId}`, placement)),

  checklist: (taskId: string): Promise<ChecklistLine[]> =>
    isDemoMode() ? demoLines(taskId) : send(api.get(`/tasks/${taskId}/checklist`)),

  addLine: (taskId: string, text: string): Promise<ChecklistLine[]> =>
    isDemoMode()
      ? demoLines(taskId, (lines) => [
          ...lines,
          {
            id: demoId(),
            taskId,
            text: text.trim(),
            position: nextPosition(lines),
            doneAt: null,
            doneBy: null,
            createdBy: demoUser,
            createdAt: new Date().toISOString(),
          },
        ])
      : send(api.post(`/tasks/${taskId}/checklist`, { text })),

  updateLine: (taskId: string, lineId: string, change: { text?: string; done?: boolean }): Promise<ChecklistLine[]> =>
    isDemoMode()
      ? demoLines(taskId, (lines) =>
          lines.map((line) =>
            line.id !== lineId
              ? line
              : {
                  ...line,
                  ...(change.text !== undefined ? { text: change.text.trim() } : {}),
                  ...(change.done !== undefined
                    ? { doneAt: change.done ? new Date().toISOString() : null, doneBy: change.done ? demoUser : null }
                    : {}),
                  updatedBy: demoUser,
                },
          ),
        )
      : send(api.patch(`/tasks/${taskId}/checklist/${lineId}`, change)),

  removeLine: (taskId: string, lineId: string): Promise<ChecklistLine[]> =>
    isDemoMode()
      ? demoLines(taskId, (lines) => lines.filter((line) => line.id !== lineId))
      : send(api.delete(`/tasks/${taskId}/checklist/${lineId}`)),
};
