/**
 * The personal calendar (PLAN_V2 M3): everything with a date that is the person's, in one list - their tasks and
 * plan steps (M2), the work they gave to others, directives given to or by them (M14), their development goals (M8),
 * their goals for the day, their pinned notes with a reminder date, and their leave (M12). Each item says what it is
 * and where it opens. Pure: MyCalendarService loads, this merges; my-calendar.spec.ts states it.
 */

export type CalendarKind = 'task' | 'assigned' | 'directive' | 'goal' | 'daily' | 'pin' | 'leave';

export interface CalendarItem {
  id: string;
  kind: CalendarKind;
  date: string;
  title: string;
  /** Finished items stay on the day they were due, marked done. */
  done: boolean;
  /** Late: its day has passed and it is not done. */
  late: boolean;
  path: string;
  /** Leave only: its last day; the item sits on its first day inside the period. */
  until?: string;
  /** Work given to others only: whom it was given to, so the page can name them. */
  assigneeId?: string;
  /** Tasks the server raised (a 5S follow-up...) keep their title as a key; the clients word it in the reader's language. */
  titleKey?: string | null;
  titleParams?: Record<string, string | number> | null;
}

/** A task as the calendar reads it; the key and its params come along so a raised title is not shown in English. */
type CalendarTask = {
  id: string;
  title: string;
  dueDate?: string | null;
  status: string;
  titleKey?: string | null;
  titleParams?: Record<string, string | number> | null;
};

export interface CalendarSources {
  tasks: CalendarTask[];
  /** Tasks the person added and gave to somebody else: theirs to follow up, not to do. */
  assigned?: Array<CalendarTask & { assigneeId?: string | null }>;
  directives: Array<{ id: string; title: string; dueDate?: string | null; status: string }>;
  goals: Array<{ id: string; skill: string; dueDate?: string | null; status: string }>;
  pins: Array<{ id: string; title: string; remindOn?: string | null; taskId?: string | null }>;
  /** The kind is the item's title (vacation, sick, ...); the page words it. */
  leave?: Array<{ id: string; kind: string; startsOn: string; endsOn: string }>;
  /** The person's goals for a day (DailyGoal); a day's goal is never late, the day simply ends. */
  dailyGoals?: Array<{ id: string; title: string; date: string; completed: boolean }>;
}

/** Every dated item between `from` and `to` (inclusive, YYYY-MM-DD), by day, tasks first within a day. */
export const myCalendar = (sources: CalendarSources, from: string, to: string, today: string): CalendarItem[] => {
  const day = (value?: string | null) => (value ? String(value).slice(0, 10) : null);
  const inRange = (date: string | null): date is string => !!date && date >= from && date <= to;
  const item = (kind: CalendarKind, id: string, title: string, date: string, done: boolean, path: string): CalendarItem => ({
    id: `${kind}-${id}`,
    kind,
    date,
    title,
    done,
    late: !done && date < today,
    path,
  });
  // Only a raised task carries its key; a typed title has none and is shown as written.
  const wording = (t: CalendarTask) => (t.titleKey ? { titleKey: t.titleKey, titleParams: t.titleParams ?? null } : {});
  const order: Record<CalendarKind, number> = { leave: -1, task: 0, assigned: 1, directive: 2, goal: 3, daily: 4, pin: 5 };
  return [
    ...sources.tasks.filter((t) => inRange(day(t.dueDate))).map((t) => ({ ...item('task', t.id, t.title, day(t.dueDate)!, t.status === 'done', `/tasks/${t.id}`), ...wording(t) })),
    ...(sources.assigned ?? [])
      .filter((t) => !!t.assigneeId && inRange(day(t.dueDate)))
      .map((t) => ({ ...item('assigned', t.id, t.title, day(t.dueDate)!, t.status === 'done', `/tasks/${t.id}`), assigneeId: t.assigneeId!, ...wording(t) })),
    ...sources.directives.filter((d) => inRange(day(d.dueDate))).map((d) => item('directive', d.id, d.title, day(d.dueDate)!, d.status === 'done', '/dashboard')),
    ...sources.goals.filter((g) => inRange(day(g.dueDate))).map((g) => item('goal', g.id, g.skill, day(g.dueDate)!, g.status === 'done', '/development')),
    ...(sources.dailyGoals ?? [])
      .filter((g) => inRange(day(g.date)))
      .map((g) => ({ ...item('daily', g.id, g.title, day(g.date)!, g.completed, '/goals'), late: false })),
    // A pin that became a task is the task now; it is not shown twice.
    ...sources.pins.filter((p) => !p.taskId && inRange(day(p.remindOn))).map((p) => item('pin', p.id, p.title, day(p.remindOn)!, false, '/notes')),
    // Leave that touches the period, once, on its first day inside it; never late.
    ...(sources.leave ?? [])
      .filter((l) => day(l.startsOn)! <= to && day(l.endsOn)! >= from)
      .map((l) => {
        const first = day(l.startsOn)! < from ? from : day(l.startsOn)!;
        return { ...item('leave', l.id, l.kind, first, false, '/account'), late: false, until: day(l.endsOn)! };
      }),
  ].sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind] || a.title.localeCompare(b.title));
};
