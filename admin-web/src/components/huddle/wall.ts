/**
 * The rules of the screen on the wall (pages/WallPage.tsx): which five things the meeting settles today, how the
 * areas stand, and what stands in the way by kind. Pure functions; wall.test.ts states the rules.
 */
import { BLOCKER_KINDS, Blocker } from '../../services/blockers.service';
import type { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';
import type { WorkTask } from '../../types/operations.types';
import { getDaysUntilDate } from '../fives/auditSchedule';
import { daysSince, isFix, STALLED_AFTER_DAYS } from '../widgets/managerDay';

/** «Өнөөдөр шийдэх 5 зүйл». */
export const DECIDED_TODAY = 5;
/** Work this close to its day is settled now or it will be late. */
const SOON_DAYS = 2;

/** What the meeting does about a task: gives it to somebody, sets its day, or gives it to somebody else. */
export type WallAct = 'assign' | 'due' | 'person';

export interface WallDecision {
  task: WorkTask;
  act: WallAct;
  /** Days late; nought or less is not late yet. Null without a due day. */
  late: number | null;
  /** Days a fix has stood untouched, when that is why it is here. */
  idle?: number;
}

/**
 * The most pressing first: work with nobody on it that is late or nearly due, fixes nobody has moved, fixes due in
 * a day or two, and the rest of the late work. At most two of a kind while other kinds wait, so five late tasks do
 * not hide the one nobody has.
 */
export const wallDecisions = (tasks: WorkTask[], today: string, settled: ReadonlySet<string> = new Set()): WallDecision[] => {
  const waiting = tasks
    .filter((task) => task.status !== 'done' && task.status !== 'backlog' && !settled.has(task.id))
    .map((task) => ({ task, late: task.dueDate ? -getDaysUntilDate(task.dueDate.slice(0, 10), today) : null }));
  const worst = (a: { late: number | null }, b: { late: number | null }) => (b.late ?? -999) - (a.late ?? -999);
  const idleOf = (task: WorkTask) => daysSince(task.updatedAt ?? task.createdAt, today);

  const kinds: WallDecision[][] = [
    waiting.filter(({ task, late }) => !task.assigneeId && late !== null && late >= -SOON_DAYS).map((item) => ({ ...item, act: 'assign' as const })),
    waiting
      .filter(({ task }) => task.assigneeId && isFix(task) && idleOf(task) >= STALLED_AFTER_DAYS)
      .map((item) => ({ ...item, act: 'due' as const, idle: idleOf(item.task) })),
    waiting.filter(({ task, late }) => task.assigneeId && isFix(task) && late !== null && late <= 0 && late >= -SOON_DAYS).map((item) => ({ ...item, act: 'person' as const })),
    waiting.filter(({ task, late }) => task.assigneeId && late !== null && late > 0).map((item) => ({ ...item, act: 'due' as const })),
  ];

  const taken = new Set<string>();
  const take = (from: WallDecision[], most: number) =>
    from
      .filter(({ task }) => !taken.has(task.id))
      .sort(worst)
      .slice(0, most)
      .map((decision) => {
        taken.add(decision.task.id);
        return decision;
      });
  const first = kinds.flatMap((kind) => take(kind, 2));
  const rest = kinds.flatMap((kind) => take(kind, DECIDED_TODAY));
  return [...first, ...rest].slice(0, DECIDED_TODAY);
};

/** Checked areas of the meeting's department, or of everybody, worst first. */
export const areasInOrder = (plans: FiveSLayoutPlan[], departmentId: string): FiveSZone[] =>
  plans
    .flatMap((plan) => plan.zones ?? [])
    .filter((zone) => typeof zone.lastAuditScore === 'number' && (!departmentId || zone.departmentId === departmentId))
    .sort((a, b) => a.lastAuditScore! - b.lastAuditScore!);

/** What stands in the way, by kind, the most first; a kind with nothing in it is left out. */
export const blockersByKind = (blockers: Blocker[], departmentId: string) => {
  const mine = blockers.filter((blocker) => !departmentId || blocker.departmentId === departmentId);
  return BLOCKER_KINDS.map((kind) => ({ kind, blockers: mine.filter((blocker) => blocker.kind === kind) }))
    .filter((group) => group.blockers.length)
    .sort((a, b) => b.blockers.length - a.blockers.length);
};
