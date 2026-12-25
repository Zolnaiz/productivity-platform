/**
 * "My calendar" (PLAN_V2 M3) on the calendar page: everything dated that is mine - my tasks and plan steps, the work
 * I gave to others, directives given to or by me, development goals, my goals for the day, pins - for the next week
 * or month, by day, late items marked. From GET /calendar/mine (backend my-calendar.ts); the demo workspace has none.
 *
 * The month view starts with a real calendar: weeks Monday to Sunday, each day saying how many things fall on it.
 * Whoever may give out work (tasks:create) adds a task on a day by clicking it: that opens the new-task form on the
 * tasks page with the day as its due date (TasksPage reads ?due=), so a task is made in one place only.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { apiErrorMessage } from '../../i18n/apiError';
import { get, isDemoMode } from '../../services/api';
import { peopleService } from '../../services/people.service';
import { TeamUser, memberName } from '../../types/people.types';
import { localDay } from '../../utils/localDay';
import Card from '../common/Card';
import { raisedTitle } from '../common/raisedText';

export interface CalendarItem {
  id: string;
  kind: 'task' | 'assigned' | 'directive' | 'goal' | 'daily' | 'pin' | 'leave';
  date: string;
  title: string;
  done: boolean;
  late: boolean;
  path: string;
  /** Leave only: its last day. */
  until?: string;
  /** A task the server raised: its title as a key, worded here in the reader's language. */
  titleKey?: string | null;
  titleParams?: Record<string, string | number> | null;
  /** Work given to others only: whom it went to, named from the team list. */
  assigneeId?: string;
}

const kindTone: Record<CalendarItem['kind'], string> = {
  task: 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200',
  assigned: 'bg-sky-50 text-sky-800 dark:bg-sky-950/40 dark:text-sky-200',
  directive: 'bg-purple-50 text-purple-800 dark:bg-purple-950/40 dark:text-purple-200',
  goal: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
  daily: 'bg-lime-50 text-lime-900 dark:bg-lime-950/40 dark:text-lime-100',
  pin: 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100',
  leave: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
};

const addDays = (day: string, days: number) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** 0 for Monday ... 6 for Sunday, on the calendar (no clock, so no time zone). */
const weekdayOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
};

/** Every day from the Monday of `from`'s week to the Sunday of `to`'s, in whole weeks. */
export const calendarWeeks = (from: string, to: string): string[][] => {
  const first = addDays(from, -weekdayOf(from));
  const last = addDays(to, 6 - weekdayOf(to));
  const weeks: string[][] = [];
  for (let day = first; day <= last; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, index) => addDays(day, index)));
  }
  return weeks;
};

/** Where a click on a day leads: the new-task form, due that day. */
const newTaskOn = (day: string) => `/tasks?due=${day}`;

const MyCalendar = () => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  // Giving out work is a planner's act (the server refuses it to others), so only they get the add buttons.
  const canAdd = hasPermission('tasks:create');
  const [span, setSpan] = useState<7 | 31>(7);
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  // Said in place of the list: "nothing planned" would be believed.
  const [error, setError] = useState<string | null>(null);
  const today = localDay();

  useEffect(() => {
    // The week's answer must not land over the month asked for after it.
    let active = true;
    if (isDemoMode()) {
      setItems([]);
      return undefined;
    }
    setError(null);
    // Late, unfinished work from the past fortnight stays in view until it is done.
    get<{ items: CalendarItem[] }>(`/calendar/mine?from=${addDays(today, -14)}&to=${addDays(today, span)}`)
      .then((answer) => active && setItems(answer.items.filter((item) => item.date >= today || item.late)))
      .catch((loadError) => {
        if (!active) return;
        setItems([]);
        setError(apiErrorMessage(loadError, t));
      });
    return () => {
      active = false;
    };
  }, [span, today, t]);

  // Names for work given to others; the team list is read only when there is such work to name.
  const [members, setMembers] = useState<TeamUser[]>([]);
  const givesOut = (items ?? []).some((item) => item.kind === 'assigned');
  useEffect(() => {
    if (!givesOut || members.length) return;
    peopleService.getMembers().then(setMembers).catch(() => setMembers([]));
  }, [givesOut, members.length]);
  const nameOf = (userId: string) => {
    const member = members.find((candidate) => candidate.id === userId);
    return member ? memberName(member) : null;
  };

  const byDay = useMemo(() => {
    const groups = new Map<string, CalendarItem[]>();
    (items ?? []).forEach((item) => groups.set(item.date, [...(groups.get(item.date) ?? []), item]));
    return groups;
  }, [items]);

  const weekdays = t('calendar.weekdays').split(',');

  return (
    <Card
      title={t('calendar.mine')}
      loading={!items}
      actions={
        <div role="radiogroup" aria-label={t('calendar.span')} className="flex gap-1">
          {([7, 31] as const).map((days) => (
            <button
              key={days}
              type="button"
              role="radio"
              aria-checked={span === days}
              onClick={() => setSpan(days)}
              className={`rounded-full border px-2.5 py-1 text-xs ${span === days ? 'border-gray-900 bg-gray-900 text-white dark:border-gray-100 dark:bg-gray-100 dark:text-gray-900' : 'border-gray-300 text-gray-700 dark:border-gray-600 dark:text-gray-300'}`}
            >
              {t(days === 7 ? 'calendar.week' : 'calendar.month')}
            </button>
          ))}
        </div>
      }
    >
      {span === 31 && (
        <div role="grid" aria-label={t('calendar.monthGrid')} className="mb-4 grid grid-cols-7 gap-1 text-center text-xs" data-testid="month-grid">
          {weekdays.map((name) => (
            <div key={name} role="columnheader" className="py-1 font-medium text-gray-500 dark:text-gray-400">{name}</div>
          ))}
          {calendarWeeks(today, addDays(today, 31)).flat().map((day) => {
            const rows = byDay.get(day) ?? [];
            const late = rows.some((item) => item.late);
            const past = day < today;
            const label = day.slice(8) === '01' || day === today ? day.slice(5).replace('-', '/') : String(Number(day.slice(8)));
            const body = (
              <>
                <span className={`block ${day === today ? 'font-bold text-gray-900 dark:text-white' : ''}`}>{label}</span>
                {rows.length > 0 && (
                  <span
                    data-testid={`count-${day}`}
                    className={`mt-0.5 inline-block rounded-full px-1.5 ${late ? 'bg-red-100 text-red-800 dark:bg-red-950/50 dark:text-red-300' : 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-200'}`}
                  >
                    {t('calendar.dayCount', { count: rows.length })}
                  </span>
                )}
              </>
            );
            const tone = `min-h-[3.25rem] rounded-md border p-1 ${past ? 'border-transparent text-gray-400 dark:text-gray-600' : 'border-gray-200 text-gray-700 dark:border-gray-700 dark:text-gray-300'}`;
            // A day still ahead is a place to add work; a past one only says what is still late there.
            return canAdd && !past ? (
              <Link key={day} role="gridcell" to={newTaskOn(day)} aria-label={t('calendar.addOn', { day })} className={`${tone} hover:border-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30`}>
                {body}
              </Link>
            ) : (
              <div key={day} role="gridcell" className={tone}>{body}</div>
            );
          })}
        </div>
      )}
      <div className="space-y-3" data-testid="my-calendar">
        {[...byDay.entries()].map(([day, rows]) => (
          <div key={day} className="grid gap-2 md:grid-cols-[120px_1fr]">
            <div className={`flex items-center gap-1 text-sm font-semibold ${day < today ? 'text-red-700 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>
              {day}
              {canAdd && day >= today && (
                <Link to={newTaskOn(day)} aria-label={t('calendar.addOn', { day })} className="rounded p-0.5 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-gray-800 dark:hover:text-white">
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
            <ul className="space-y-1">
              {rows.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${kindTone[item.kind]}`}>{t(`calendar.kind.${item.kind}`)}</span>
                  <Link to={item.path} className={`hover:underline ${item.done ? 'text-gray-500 line-through' : 'text-gray-900 dark:text-white'}`}>
                    {/* A leave item's title is its kind, worded here; it runs to its last day. */}
                    {item.kind === 'leave' ? `${t(`leave.kind.${item.title}`)} · ${t('leave.until', { day: item.until })}` : raisedTitle({ title: item.title, titleKey: item.titleKey ?? undefined, titleParams: item.titleParams ?? undefined }, t)}
                  </Link>
                  {item.kind === 'assigned' && item.assigneeId && nameOf(item.assigneeId) && (
                    <span className="text-xs text-gray-500 dark:text-gray-400">→ {nameOf(item.assigneeId)}</span>
                  )}
                  {item.late && <span className="text-xs font-medium text-red-700 dark:text-red-400">{t('plan.late')}</span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        {items && !items.length && !error && <p className="text-sm text-gray-600 dark:text-gray-400">{t('calendar.nothingMine')}</p>}
      </div>
    </Card>
  );
};

export default MyCalendar;
