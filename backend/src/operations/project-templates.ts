/**
 * Project templates (PLAN_V2 M2 "төслийг загвар болгон хадгалж, дараагийн ижил төсөлд ашиглах"): a finished or running
 * project's plan - phases in order, the steps in each with their estimates, priorities and checklists, which step
 * waits for which - saved under a name, and later laid out again as a new project from a new start day.
 *
 *   save    project + phases + steps + checklist  →  TemplatePlan (dates become days after the project's start)
 *   apply   TemplatePlan + start day              →  phases and steps with dates moved to the new start
 *
 * Who did the work, what was done and when are never copied: a template is the shape of the work, not its history.
 * A step's prerequisite is kept by its place in the plan, since the new steps get new ids. Pure functions;
 * ProjectTemplatesService loads and saves; project-templates.spec.ts states the rules.
 */
import { MAX_PHASE_NAME } from './project-plan';

export const MAX_TEMPLATES = 50;
export const MAX_TEMPLATE_STEPS = 200;
export const MAX_TEMPLATE_NAME = 120;
const MAX_CHECKLIST_LINES = 50;
const PRIORITIES = ['low', 'medium', 'high', 'urgent'];

export interface TemplateStep {
  title: string;
  description: string;
  estimatedHours: number;
  priority: string;
  /** Days after the project's start the step is due; null for no date. */
  dueOffsetDays: number | null;
  /** The place (0-based, across the whole plan) of the step this one waits for. */
  dependsOn: number | null;
  checklist: string[];
}

export interface TemplatePhase {
  name: string;
  dueOffsetDays: number | null;
  steps: TemplateStep[];
}

export interface TemplatePlan {
  phases: TemplatePhase[];
  /** Steps not placed in any phase. */
  unphased: TemplateStep[];
}

/** What the service hands over from the project being saved. */
export interface SourcePhase {
  id: string;
  name: string;
  position?: number | null;
  dueDate?: string | null;
}

export interface SourceStep {
  id: string;
  title: string;
  description?: string | null;
  estimatedHours?: number | null;
  priority?: string | null;
  dueDate?: string | null;
  phaseId?: string | null;
  position?: number | null;
  dependsOnTaskId?: string | null;
  createdAt?: Date | string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const dayTime = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(dayTime(value));

export const addDays = (day: string, days: number) => new Date(dayTime(day) + days * DAY_MS).toISOString().slice(0, 10);
const offset = (date: string | null | undefined, start: string) => (isDay(date) ? Math.round((dayTime(date) - dayTime(start)) / DAY_MS) : null);

/** A template's name, trimmed; null when it is too short to tell templates apart. */
export const cleanTemplateName = (value: unknown) => {
  const name = typeof value === 'string' ? value.trim().slice(0, MAX_TEMPLATE_NAME) : '';
  return name.length >= 2 ? name : null;
};

/**
 * The day the saved plan counts from: the project's start, or else its earliest dated phase or step, or else today.
 * Offsets are then days after it, so a plan saved from a project that began in March lays out the same from June.
 */
export const anchorOf = (projectStart: string | null | undefined, phases: SourcePhase[], steps: SourceStep[], today: string) => {
  if (isDay(projectStart)) return projectStart.slice(0, 10);
  const dates = [...phases.map((phase) => phase.dueDate), ...steps.map((step) => step.dueDate)].filter(isDay).map((day) => day.slice(0, 10));
  return dates.length ? dates.sort()[0] : today;
};

const byPlace = <T extends { position?: number | null; createdAt?: Date | string }>(a: T, b: T) =>
  (a.position ?? 0) - (b.position ?? 0) || +new Date(a.createdAt ?? 0) - +new Date(b.createdAt ?? 0);

/** The project's plan as a template. Steps beyond MAX_TEMPLATE_STEPS are left out, last ones first. */
export const templateFrom = (
  start: string,
  phases: SourcePhase[],
  steps: SourceStep[],
  checklists: Map<string, string[]>,
): TemplatePlan => {
  const orderedPhases = [...phases].sort(byPlace);
  const phaseIds = new Set(orderedPhases.map((phase) => phase.id));
  const groups = [
    ...orderedPhases.map((phase) => steps.filter((step) => step.phaseId === phase.id).sort(byPlace)),
    steps.filter((step) => !step.phaseId || !phaseIds.has(step.phaseId)).sort(byPlace),
  ];
  // Every step's place across the plan, phases first and the unplaced last, so a prerequisite can be found again.
  const ordered = groups.flat().slice(0, MAX_TEMPLATE_STEPS);
  const placeOf = new Map(ordered.map((step, index) => [step.id, index]));
  const toStep = (step: SourceStep): TemplateStep => ({
    title: step.title.trim().slice(0, 255),
    description: (step.description ?? '').slice(0, 2000),
    estimatedHours: Math.max(0, Number(step.estimatedHours) || 0),
    priority: PRIORITIES.includes(step.priority ?? '') ? (step.priority as string) : 'medium',
    dueOffsetDays: offset(step.dueDate, start),
    dependsOn: step.dependsOnTaskId != null ? placeOf.get(step.dependsOnTaskId) ?? null : null,
    checklist: (checklists.get(step.id) ?? []).slice(0, MAX_CHECKLIST_LINES),
  });
  const kept = (list: SourceStep[]) => list.filter((step) => placeOf.has(step.id)).map(toStep);
  return {
    phases: orderedPhases.map((phase, index) => ({
      name: phase.name.slice(0, MAX_PHASE_NAME),
      dueOffsetDays: offset(phase.dueDate, start),
      steps: kept(groups[index]),
    })),
    unphased: kept(groups[groups.length - 1]),
  };
};

export const stepCount = (plan: TemplatePlan) => plan.phases.reduce((sum, phase) => sum + phase.steps.length, 0) + plan.unphased.length;

/** The plan laid out from `start`: every phase and step with its date, steps in plan order with their prerequisite's place. */
export const layOut = (plan: TemplatePlan, start: string) => {
  const due = (days: number | null) => (days === null ? null : addDays(start, days));
  const steps: Array<TemplateStep & { phaseIndex: number | null; position: number; dueDate: string | null }> = [];
  plan.phases.forEach((phase, phaseIndex) =>
    phase.steps.forEach((step, position) => steps.push({ ...step, phaseIndex, position, dueDate: due(step.dueOffsetDays) })),
  );
  plan.unphased.forEach((step, position) => steps.push({ ...step, phaseIndex: null, position, dueDate: due(step.dueOffsetDays) }));
  return {
    phases: plan.phases.map((phase, position) => ({ name: phase.name, position, dueDate: due(phase.dueOffsetDays) })),
    // A prerequisite that is not an earlier step of the plan is dropped rather than left pointing nowhere.
    steps: steps.map((step, index) => ({ ...step, dependsOn: step.dependsOn !== null && step.dependsOn < steps.length && step.dependsOn !== index ? step.dependsOn : null })),
  };
};
