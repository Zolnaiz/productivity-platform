/**
 * The rules behind "my day" (MyDayCard) and "today's log" (DayLogCard): which of my work belongs under which
 * heading, which of it is a 5S check rather than something to tick off, and what a day's log starts filled with.
 * Pure functions over the records the page already has (useHomeDay); myDay.test.ts states the rules.
 */
import type { TFunction } from 'i18next';
import { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';
import { TimeEntry, WorkLog, WorkTask } from '../../types/operations.types';
import { dayOfStamp } from '../../utils/localDay';
import { getAuditDueDate, getDaysUntilDate, isAuditDue } from '../fives/auditSchedule';

/** How far ahead "the next 7 days" looks. */
export const UPCOMING_DAYS = 7;

/** An area and the plan it is drawn on: what a link to its page is made of. */
export interface Area {
  planId: string;
  zone: FiveSZone;
}

/** One line of the list: a task of mine, or an area of mine whose check is due (with the task raised for it, if any). */
export type DayLine =
  | { kind: 'task'; key: string; task: WorkTask; due: string }
  | { kind: 'check'; key: string; area: Area; task?: WorkTask; due: string };

export type DayGroupKey = 'late' | 'today' | 'upcoming' | 'underWay' | 'noDate';

export interface DayGroup {
  key: DayGroupKey;
  lines: DayLine[];
}

const ORDER: DayGroupKey[] = ['late', 'today', 'upcoming', 'underWay', 'noDate'];

export const areasOf = (plans: FiveSLayoutPlan[]): Area[] =>
  plans.flatMap((plan) => plan.zones.map((zone) => ({ planId: plan.id, zone })));

/** «A05 · Багажны өрөө». */
export const areaName = ({ zone }: Area) => [zone.code, zone.name].filter(Boolean).join(' · ');

/**
 * The area a task asks to have checked, or undefined when it is ordinary work. The server raises such a task when a
 * check falls due, under the source id `due-<area>` or `due-<area>-t<layer>` (backend audit-schedule.ts and
 * audit-tiers.ts); walking the area closes it, so a "done" button on it would record a check nobody made.
 */
export const checkedArea = (task: WorkTask, areas: Area[]): Area | undefined => {
  const asked = task.sourceId?.startsWith('due-') ? task.sourceId.slice('due-'.length) : '';
  return asked ? areas.find(({ zone }) => asked.replace(/-t\d+$/, '') === zone.id || asked === zone.id) : undefined;
};

export const isMyOpenWork = (task: WorkTask, me: string) =>
  // Backlog is nobody's promise yet, so it is neither late nor due.
  task.assigneeId === me && task.status !== 'done' && task.status !== 'backlog';

/** Where a line goes; null for work that is not due soon and not started. */
const groupOf = (due: string, today: string, task?: WorkTask): DayGroupKey | null => {
  if (due && due < today) return 'late';
  if (due === today) return 'today';
  if (due && getDaysUntilDate(due, today) <= UPCOMING_DAYS) return 'upcoming';
  // A line one put on one's own list is for today until it is ticked off.
  if (task?.sourceType === 'self' && !due) return 'today';
  if (task?.status === 'in_progress' || task?.status === 'review') return 'underWay';
  return due ? null : 'noDate';
};

/**
 * My work under the headings it needs me in: late (longest first), today, the next 7 days, under way, without a date.
 * An area I own whose check is due stands among them, once, whether or not a task was raised for it.
 */
export const groupMyDay = (tasks: WorkTask[], plans: FiveSLayoutPlan[], me: string, today: string): DayGroup[] => {
  const areas = areasOf(plans);
  const lines: DayLine[] = tasks
    .filter((task) => isMyOpenWork(task, me))
    .map((task): DayLine => {
      const due = task.dueDate?.slice(0, 10) ?? '';
      const area = checkedArea(task, areas);
      return area ? { kind: 'check', key: task.id, area, task, due } : { kind: 'task', key: task.id, task, due };
    });
  const asked = new Set(lines.map((line) => (line.kind === 'check' ? line.area.zone.id : '')));
  for (const area of areas) {
    if (area.zone.ownerId !== me || asked.has(area.zone.id) || !isAuditDue(area.zone, today)) continue;
    lines.push({ kind: 'check', key: `area-${area.zone.id}`, area, due: getAuditDueDate(area.zone) || today });
  }

  return ORDER.map((key) => ({
    key,
    lines: lines
      .filter((line) => groupOf(line.due, today, line.task) === key)
      .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999')),
  })).filter((group) => group.lines.length);
};

/** When a line is due, in words: «63 хоног хоцорсон», «маргааш», «даваа, 12/28». Nothing for today or no date. */
export const dueInWords = (due: string, today: string, t: TFunction): string => {
  if (!due || due === today) return '';
  const days = getDaysUntilDate(due, today);
  if (days < 0) return t('myDay.daysLate', { count: -days });
  if (days === 1) return t('myDay.tomorrow');
  const [year, month, day] = due.split('-').map(Number);
  return t('myDay.onDay', { weekday: t(`dashboard.weekday.${new Date(year, month - 1, day).getDay()}`).toLowerCase(), month, day });
};

/** My work finished today, by the day the server stamped - never by today's status alone. */
export const finishedToday = (tasks: WorkTask[], me: string, today: string) =>
  tasks.filter((task) => task.assigneeId === me && task.status === 'done' && dayOfStamp(task.completedAt) === today);

const day = (value?: string) => value?.slice(0, 10) ?? '';

/** Hours somebody recorded between two days: clock entries, and written logs that carry no clock entry of their own. */
export const hoursBetween = (logs: WorkLog[], entries: TimeEntry[], me: string, from: string, to: string) => {
  const clocked = entries.filter((entry) => entry.userId === me);
  const linked = new Set(clocked.map((entry) => entry.workLogId).filter(Boolean));
  const within = (value?: string) => day(value) >= from && day(value) <= to;
  const total =
    clocked.filter((entry) => within(entry.workDate)).reduce((sum, entry) => sum + Number(entry.hours || 0), 0) +
    logs
      .filter((log) => log.userId === me && within(log.logDate) && !linked.has(log.id))
      .reduce((sum, log) => sum + Number(log.hours || 0), 0);
  return Math.round(total * 100) / 100;
};

/** One finished task offered to the day's log, with the hours it probably took. */
export interface LogLine {
  task: WorkTask;
  hours: number;
}

/**
 * What today's log starts with: each task finished today that no log of today mentions, with the hours written on it
 * that were not logged on an earlier day - else what was planned for it. Left at 0 when neither says anything.
 */
export const logLinesFor = (tasks: WorkTask[], logs: WorkLog[], entries: TimeEntry[], me: string, today: string): LogLine[] => {
  const written = new Set(logs.filter((log) => log.userId === me && day(log.logDate) === today).map((log) => log.taskId));
  return finishedToday(tasks, me, today)
    .filter((task) => !written.has(task.id))
    .map((task) => {
      const logged = entries
        .filter((entry) => entry.userId === me && entry.taskId === task.id)
        .reduce((sum, entry) => sum + Number(entry.hours || 0), 0);
      const known = Number(task.actualHours) || Number(task.estimatedHours) || 0;
      return { task, hours: Math.min(Math.max(known - logged, 0), 24) };
    });
};
