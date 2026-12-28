/**
 * What a manager's home page counts and asks (ManagerFigures, DecisionList): four figures, each with the one thing
 * that says where to look, and the decisions that wait for this person. Pure functions over useHomeDay's records;
 * managerDay.test.ts states the rules.
 */
import { WorkTask } from '../../types/operations.types';
import { ApprovalRequest } from '../../services/requests.service';
import { ExpenseItem } from '../../types/finance.types';
import { Idea } from '../../types/idea.types';
import { dayOfStamp } from '../../utils/localDay';
import { areasBelow, areasOf } from '../fives/areas';
import { getDaysUntilDate } from '../fives/auditSchedule';
import type { HomeDay } from './useHomeDay';

/** A fix nobody has touched for this many days is stalled. */
export const STALLED_AFTER_DAYS = 3;
/** How far ahead work with nobody on it is counted as pressing. */
const SOON_DAYS = 7;
/** «9 нь гуравхан хүнд байна»: how many people that sentence is about. */
const FEW_PEOPLE = 3;

const isCommitted = (task: WorkTask) => task.status !== 'done' && task.status !== 'backlog';
const dueOf = (task: WorkTask) => task.dueDate?.slice(0, 10) ?? '';
const byDue = (a: WorkTask, b: WorkTask) => (dueOf(a) || '9999').localeCompare(dueOf(b) || '9999');

/** Whole days since a stamp, on the reader's calendar. */
export const daysSince = (stamp: string | null | undefined, today: string) =>
  stamp ? Math.max(0, -getDaysUntilDate(dayOfStamp(stamp), today)) : 0;

export const lateTasks = (tasks: WorkTask[], today: string) =>
  tasks.filter((task) => isCommitted(task) && dueOf(task) && dueOf(task) < today);

export const unassignedTasks = (tasks: WorkTask[]) => tasks.filter((task) => isCommitted(task) && !task.assigneeId).sort(byDue);

export interface ManagerFigures {
  /** `few`: how many of the late tasks the (at most three) people with most of them hold. */
  late?: { count: number; few: number; people: number };
  below?: { count: number; codes: string[] };
  unassigned?: { count: number; soon: number };
  /** `longest`: how many days the request that has waited longest has waited. */
  requests?: { count: number; longest: number };
}

export const managerFigures = (day: HomeDay, today: string): ManagerFigures => {
  const figures: ManagerFigures = {};
  if (day.tasks) {
    const late = lateTasks(day.tasks, today);
    const perPerson = new Map<string, number>();
    late.forEach((task) => task.assigneeId && perPerson.set(task.assigneeId, (perPerson.get(task.assigneeId) ?? 0) + 1));
    const most = [...perPerson.values()].sort((a, b) => b - a).slice(0, FEW_PEOPLE);
    figures.late = { count: late.length, few: most.reduce((sum, count) => sum + count, 0), people: most.length };

    const unassigned = unassignedTasks(day.tasks);
    figures.unassigned = {
      count: unassigned.length,
      soon: unassigned.filter((task) => dueOf(task) && getDaysUntilDate(dueOf(task), today) <= SOON_DAYS).length,
    };
  }
  if (day.plans) {
    const below = areasBelow(areasOf(day.plans));
    figures.below = { count: below.length, codes: below.slice(0, 3).map(({ zone }) => zone.code || zone.name) };
  }
  if (day.requests) {
    figures.requests = {
      count: day.requests.length,
      longest: Math.max(0, ...day.requests.map((request) => daysSince(request.submittedAt, today))),
    };
  }
  return figures;
};

/** One thing waiting for this person, with the record it is about. */
export type Decision =
  | { kind: 'unassigned'; id: string; task: WorkTask }
  | { kind: 'request'; id: string; request: ApprovalRequest; waited: number }
  | { kind: 'review'; id: string; task: WorkTask; waited: number }
  | { kind: 'handedIn'; id: string; task: WorkTask; waited: number }
  | { kind: 'idea'; id: string; idea: Idea }
  | { kind: 'stalled'; id: string; task: WorkTask; idle: number }
  | { kind: 'expense'; id: string; expense: ExpenseItem };

/** Work a finding raised: it is a manager's business when nobody moves it, because the area stays as it was found. */
export const isFix = (task: WorkTask) => task.sourceType === 'audit_run' || task.sourceType === 'gemba_walk' || task.sourceType === 'five_s_red_tag';

/**
 * What waits for this person, the most pressing of each kind first and the kinds taking turns, so thirty tasks with
 * nobody on them do not push the one request off the screen. One's own idea, documents and expense are left out:
 * the server lets nobody decide on their own.
 */
export const decisionsFor = (day: HomeDay, me: string, today: string, canReviewDocuments: boolean): Decision[] => {
  const tasks = day.tasks ?? [];
  const kinds: Decision[][] = [
    unassignedTasks(tasks).map((task) => ({ kind: 'unassigned', id: `task-${task.id}`, task })),
    (day.requests ?? [])
      .map((request): Decision & { kind: 'request' } => ({ kind: 'request', id: `request-${request.id}`, request, waited: daysSince(request.submittedAt, today) }))
      .sort((a, b) => b.waited - a.waited),
    (canReviewDocuments ? tasks : [])
      .filter((task) => task.reviewStatus === 'submitted' && task.assigneeId !== me)
      .map((task): Decision & { kind: 'review' } => ({ kind: 'review', id: `review-${task.id}`, task, waited: daysSince(task.submittedAt, today) }))
      .sort((a, b) => b.waited - a.waited),
    // Handed in without documents: the review of documents above has its own line and its own rules.
    tasks
      .filter((task) => task.status === 'review' && task.reviewStatus !== 'submitted' && task.assigneeId && task.assigneeId !== me)
      .map((task): Decision & { kind: 'handedIn' } => ({ kind: 'handedIn', id: `handed-in-${task.id}`, task, waited: daysSince(task.updatedAt, today) }))
      .sort((a, b) => b.waited - a.waited),
    (day.ideas ?? [])
      .filter((idea) => idea.status === 'submitted' && idea.authorId !== me)
      .map((idea) => ({ kind: 'idea', id: `idea-${idea.id}`, idea })),
    tasks
      .filter((task) => isFix(task) && isCommitted(task) && task.status !== 'review' && task.assigneeId && daysSince(task.updatedAt ?? task.createdAt, today) >= STALLED_AFTER_DAYS)
      .map((task): Decision & { kind: 'stalled' } => ({ kind: 'stalled', id: `stalled-${task.id}`, task, idle: daysSince(task.updatedAt ?? task.createdAt, today) }))
      .sort((a, b) => b.idle - a.idle),
    (day.expenses ?? [])
      .filter((expense) => expense.status === 'submitted' && expense.submittedBy !== me)
      .map((expense) => ({ kind: 'expense', id: `expense-${expense.id}`, expense })),
  ];

  const turns = Math.max(0, ...kinds.map((kind) => kind.length));
  return Array.from({ length: turns }, (_, turn) => kinds.map((kind) => kind[turn]).filter(Boolean)).flat();
};
