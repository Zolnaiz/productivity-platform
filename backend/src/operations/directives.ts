/**
 * Directives from the top (PLAN_V2 M14): the boss gives a manager a goal - a title, what is meant, a date - and the
 * manager accepts it and breaks it into projects (M2). Its progress is never typed: it is the share of finished
 * steps across the projects linked to it, so the boss's page shows what the work below actually says.
 *
 *   sent ─ accept (the manager it went to) ─► accepted ─ link projects … ─ finish (either side) ─► done
 *
 * Pure functions; DirectivesService loads and saves, and tells the other side at each step. directives.spec.ts
 * states the rules.
 */

import { isCalendarDay } from '../shared/dates/calendar-day';

export type DirectiveStatus = 'sent' | 'accepted' | 'done';

export const MIN_TITLE = 3;
export const MAX_TITLE = 160;
export const MAX_DESCRIPTION = 2000;

export interface DirectiveLike {
  createdBy: string;
  assigneeId: string;
  status: string;
  dueDate?: string | null;
  projectIds?: string[] | null;
}

export type DirectiveRefusal = 'not_yours' | 'wrong_state' | 'invalid';

export interface DirectiveDraft {
  title: string;
  description: string;
  dueDate: string | null;
  assigneeId: string;
}

/** A new directive from what the boss typed, or which field is wrong. */
export const cleanDirective = (input: Record<string, unknown> | null | undefined): DirectiveDraft | { invalid: string } => {
  const title = typeof input?.title === 'string' ? input.title.trim() : '';
  if (title.length < MIN_TITLE || title.length > MAX_TITLE) return { invalid: 'title' };
  const description = typeof input?.description === 'string' ? input.description.trim().slice(0, MAX_DESCRIPTION) : '';
  const assigneeId = typeof input?.assigneeId === 'string' ? input.assigneeId : '';
  if (!assigneeId) return { invalid: 'assigneeId' };
  const due = input?.dueDate;
  if (due !== undefined && due !== null && due !== '' && !(typeof due === 'string' && isCalendarDay(due.slice(0, 10)))) {
    return { invalid: 'dueDate' };
  }
  return { title, description, assigneeId, dueDate: typeof due === 'string' && due ? due.slice(0, 10) : null };
};

/** Only the manager it was sent to accepts it, once. */
export const acceptRefusal = (directive: DirectiveLike, actorId: string): DirectiveRefusal | null => {
  if (directive.assigneeId !== actorId) return 'not_yours';
  return directive.status === 'sent' ? null : 'wrong_state';
};

/** Linking a project: the manager or the boss, while it is accepted and not yet done. */
export const linkRefusal = (directive: DirectiveLike, actorId: string): DirectiveRefusal | null => {
  if (directive.assigneeId !== actorId && directive.createdBy !== actorId) return 'not_yours';
  return directive.status === 'accepted' ? null : 'wrong_state';
};

/** Marking it done: either side, once accepted. */
export const finishRefusal = linkRefusal;

export interface ProgressTask {
  projectId?: string | null;
  status: string;
}

/** Finished steps / all steps across the linked projects; 0% with nothing linked yet. */
export const directiveProgress = (projectIds: string[] | null | undefined, tasks: ProgressTask[]) => {
  const linked = new Set(projectIds ?? []);
  const counted = tasks.filter((task) => task.projectId && linked.has(task.projectId));
  const done = counted.filter((task) => task.status === 'done').length;
  return {
    projects: linked.size,
    total: counted.length,
    done,
    percent: counted.length ? Math.round((done / counted.length) * 100) : 0,
  };
};

export const isLate = (directive: DirectiveLike, today: string) =>
  directive.status !== 'done' && !!directive.dueDate && String(directive.dueDate).slice(0, 10) < today;

/** The KPIs (M&E indicators) one directive can be measured by. */
export const MAX_DIRECTIVE_INDICATORS = 5;

/**
 * Tying a KPI to a directive, or untying it: the boss who gave it from the start (the KPI is part of the ask), the
 * manager once they accepted it; nobody once it is done, so a finished directive keeps the measure it ended with.
 */
export const indicatorLinkRefusal = (directive: DirectiveLike, actorId: string): DirectiveRefusal | null => {
  if (directive.assigneeId !== actorId && directive.createdBy !== actorId) return 'not_yours';
  if (directive.status === 'done') return 'wrong_state';
  if (directive.createdBy === actorId) return null;
  return directive.status === 'accepted' ? null : 'wrong_state';
};
