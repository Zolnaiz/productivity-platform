/**
 * The rules of the task board (/tasks): which work a filter shows, in what order, what was finished lately, and where
 * a task came from. Pure functions over the records TasksPage has loaded; board.test.ts states them.
 */
import type { TFunction } from 'i18next';
import type { AttachmentOwner } from '../../services/attachment.service';
import { FiveSLayoutPlan } from '../../types/fiveS.types';
import { TaskSource, WorkTask } from '../../types/operations.types';
import { dayOfStamp, daysFromToday } from '../../utils/localDay';
import { zonePath } from '../fives/zoneLink';
import { areaName, areasOf } from '../fives/areas';
import { checkedArea, dueInWords } from '../widgets/myDay';

/** The board's stages, in order: also the statuses a task can be moved to. */
export const TASK_COLUMNS: Array<{ key: WorkTask['status']; labelKey: string }> = [
  { key: 'backlog', labelKey: 'tasks.status.backlog' },
  { key: 'todo', labelKey: 'tasks.status.todo' },
  { key: 'in_progress', labelKey: 'tasks.status.inProgress' },
  { key: 'review', labelKey: 'tasks.status.review' },
  { key: 'done', labelKey: 'tasks.status.done' },
];

/** Cards a column opens with, and how many more each press of "the rest" adds. */
export const FIRST_CARDS = 3;
export const MORE_CARDS = 20;

/**
 * What the board is narrowed to. `who` is everybody, my own department, me, or one person's id; `show` is what a
 * figure on the home page counts. All of it is kept in the address, so a narrowed board can be sent to somebody.
 */
export interface BoardFilter {
  who: 'everyone' | 'unit' | 'mine' | string;
  show: 'late' | 'unassigned' | null;
  projectId: string;
}

/** Promised work: backlog is nobody's promise yet, so it is neither open nor late. */
export const isOpen = (task: WorkTask) => task.status !== 'done' && task.status !== 'backlog';

export const dueDay = (task: WorkTask) => task.dueDate?.slice(0, 10) ?? '';

export const isLate = (task: WorkTask, today: string) => isOpen(task) && dueDay(task) !== '' && dueDay(task) < today;

/** The work of the people and the project chosen, before "late" or "nobody on it" narrows it further. */
export const inScope = (tasks: WorkTask[], filter: BoardFilter, me: string | undefined, unit: ReadonlySet<string>) =>
  tasks.filter((task) => {
    if (filter.projectId && task.projectId !== filter.projectId) return false;
    if (filter.who === 'everyone') return true;
    if (filter.who === 'unit') return Boolean(task.assigneeId && unit.has(task.assigneeId));
    return task.assigneeId === (filter.who === 'mine' ? me : filter.who);
  });

export const shownBy = (tasks: WorkTask[], show: BoardFilter['show'], today: string) =>
  show === 'late'
    ? tasks.filter((task) => isLate(task, today))
    : show === 'unassigned'
      ? tasks.filter((task) => isOpen(task) && !task.assigneeId)
      : tasks;

const URGENCY = ['high', 'medium', 'low'];

/** Soonest due first, undated last; on the same day, the more important first. */
export const bySoonest = (a: WorkTask, b: WorkTask) =>
  (dueDay(a) || '9999').localeCompare(dueDay(b) || '9999') || URGENCY.indexOf(a.priority) - URGENCY.indexOf(b.priority);

/** What is still to be done before what is finished, each soonest due first. */
export const openFirst = (a: WorkTask, b: WorkTask) =>
  Number(a.status === 'done') - Number(b.status === 'done') || bySoonest(a, b);

/** Newest finished first: the done column answers "what did we get done". */
export const byFinished = (a: WorkTask, b: WorkTask) => (b.completedAt ?? '').localeCompare(a.completedAt ?? '');

/** Finished in the last 7 days, today included, by the day the server stamped. */
export const finishedThisWeek = (tasks: WorkTask[], now: Date = new Date()) => {
  const from = daysFromToday(-6, now);
  return tasks.filter((task) => task.status === 'done' && dayOfStamp(task.completedAt) >= from);
};

/** When a task is due, in words, also for today; nothing without a date. */
export const dueWords = (task: WorkTask, today: string, t: TFunction) =>
  !dueDay(task) ? '' : task.status === 'done' ? shortDay(dueDay(task)) : dueDay(task) === today ? t('tasks.today') : dueInWords(dueDay(task), today, t);

/** 12/24, as a day is said on the floor; with the year when it is not this one. */
export const shortDay = (day: string, today: string = daysFromToday(0)) => {
  const [year, month, date] = day.split('-').map(Number);
  return `${day.slice(0, 4) === today.slice(0, 4) ? '' : `${year}/`}${month}/${date}`;
};

/** Where a task came from, in words, and the page that shows it; null for work somebody typed in. */
export const originOf = (
  task: WorkTask,
  plans: FiveSLayoutPlan[],
  today: string,
  t: TFunction,
): { label: string; to?: string } | null => {
  const areas = areasOf(plans);
  const areaPage = (area?: (typeof areas)[number]) => area && zonePath(area.planId, area.zone.id);

  if (task.sourceId?.startsWith('due-')) {
    const area = checkedArea(task, areas);
    return { label: area ? t('tasks.origin.check', { area: areaName(area) }) : t('tasks.origin.checkDue'), to: areaPage(area) };
  }
  switch (task.sourceType) {
    case 'audit_run': {
      // The follow-up names its area as "A05 - Tool room" (backend audit-records.ts); a renamed area has no link.
      const place = task.titleParams?.place;
      const area = areas.find(({ zone }) => [zone.code, zone.name].filter(Boolean).join(' - ') === place);
      const { date, score } = task.descriptionParams ?? {};
      const label =
        score === undefined
          ? t('tasks.origin.audit')
          : date === today
            ? t('tasks.origin.auditToday', { score })
            : t('tasks.origin.auditOn', { day: shortDay(String(date), today), score });
      return { label, to: areaPage(area) };
    }
    case 'five_s_red_tag': {
      const area = areas.find(({ zone }) => zone.redTags?.some((tag) => tag.id === task.sourceId));
      return { label: area ? t('tasks.origin.redTagIn', { area: areaName(area) }) : t('tasks.origin.redTag'), to: areaPage(area) };
    }
    case 'five_s_improvement':
      return { label: t('tasks.origin.improvement'), to: '/fives' };
    case 'idea':
      return { label: t('tasks.origin.idea'), to: '/ideas' };
    case 'gemba_walk':
      return { label: t('tasks.origin.gemba'), to: '/gemba' };
    default:
      return null;
  }
};

const PHOTO_OWNER: Partial<Record<TaskSource, AttachmentOwner>> = {
  audit_run: 'audit_run',
  five_s_red_tag: 'five_s_red_tag',
  five_s_improvement: 'five_s_improvement',
  idea: 'idea',
};

/**
 * The record a fix's before and after pictures belong to: the finding, not the task, so the phone that photographed
 * it and the page that shows the finding have the same pair. Null for work that fixes nothing one can photograph.
 */
export const photoRecordOf = (task: WorkTask): { ownerType: AttachmentOwner; ownerId: string } | null => {
  const ownerType = task.sourceType && PHOTO_OWNER[task.sourceType];
  return ownerType && task.sourceId && !task.sourceId.startsWith('due-') ? { ownerType, ownerId: task.sourceId } : null;
};

/** A line added today to a fix that was already open: what today's check found on top of the earlier findings. */
export const isNewLine = (line: { doneAt: string | null; createdAt?: string }, task: Pick<WorkTask, 'createdAt'>, today: string) =>
  !line.doneAt && dayOfStamp(line.createdAt) === today && Boolean(task.createdAt) && dayOfStamp(task.createdAt) < today;
