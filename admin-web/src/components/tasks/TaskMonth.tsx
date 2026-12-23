/**
 * The board's work laid out on a month by its due day. A day still ahead takes new work: "+" opens the new-task form
 * with that day filled in. On a phone, where seven columns leave no room for a title, the same days read as a list.
 */
import React, { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { WorkTask } from '../../types/operations.types';
import { calendarWeeks } from '../calendar/MyCalendar';
import { raisedTitle } from '../common/raisedText';
import { dueDay, isLate, openFirst, shortDay } from './board';

/** Titles a day has room for; the rest are a press away. */
const ROOM = 3;

interface TaskMonthProps {
  tasks: WorkTask[];
  today: string;
  openId?: string;
  /** The board's filters, kept while a task is open. */
  search: string;
  /** Absent for somebody who may not give out work. */
  onAdd?: (day: string) => void;
}

const monthAfter = (month: string, step: number) => {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + step, 1)).toISOString().slice(0, 7);
};

const TaskMonth: React.FC<TaskMonthProps> = ({ tasks, today, openId, search, onAdd }) => {
  const { t, i18n } = useTranslation();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [wide, setWide] = useState<string | null>(null);
  const [year, number] = month.split('-').map(Number);
  const lastDay = `${month}-${String(new Date(Date.UTC(year, number, 0)).getUTCDate()).padStart(2, '0')}`;
  const weeks = calendarWeeks(`${month}-01`, lastDay);

  const byDay = useMemo(() => {
    const days = new Map<string, WorkTask[]>();
    [...tasks].sort(openFirst).forEach((task) => {
      if (dueDay(task)) days.set(dueDay(task), [...(days.get(dueDay(task)) ?? []), task]);
    });
    return days;
  }, [tasks]);
  const undated = tasks.filter((task) => !dueDay(task) && task.status !== 'done').length;

  const line = (task: WorkTask) => (
    <Link
      key={task.id}
      to={{ pathname: `/tasks/${task.id}`, search }}
      aria-current={task.id === openId ? 'true' : undefined}
      title={raisedTitle(task, t)}
      className={`block truncate rounded px-1.5 py-1 text-[13px] ${
        task.status === 'done'
          ? 'text-gray-500 line-through dark:text-gray-400'
          : isLate(task, today)
            ? 'bg-red-50 text-red-800 dark:bg-red-950/40 dark:text-red-200'
            : 'bg-blue-50 text-blue-900 dark:bg-blue-950/40 dark:text-blue-100'
      } hover:underline ${task.id === openId ? 'ring-2 ring-blue-600' : ''}`}
    >
      {raisedTitle(task, t)}
    </Link>
  );
  const add = (day: string) =>
    onAdd &&
    day >= today && (
      <button
        type="button"
        aria-label={t('calendar.addOn', { day: shortDay(day, today) })}
        onClick={() => onAdd(day)}
        className="inline-flex h-7 w-7 items-center justify-center rounded text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-700"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  const step = 'inline-flex h-11 w-11 items-center justify-center rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800';

  return (
    <div data-testid="task-month" className="rounded-xl border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" aria-label={t('tasks.month.before')} onClick={() => setMonth(monthAfter(month, -1))} className={step}>
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
        </button>
        <h2 aria-live="polite" className="min-w-[160px] text-center text-[17px] font-semibold text-gray-900 dark:text-white">
          {t('tasks.month.name', {
            year,
            month: i18n.language === 'mn' ? number : new Date(year, number - 1, 1).toLocaleDateString('en-GB', { month: 'long' }),
          })}
        </h2>
        <button type="button" aria-label={t('tasks.month.after')} onClick={() => setMonth(monthAfter(month, 1))} className={step}>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
        {undated > 0 && <p className="ml-auto text-sm text-gray-600 dark:text-gray-400">{t('tasks.month.undated', { count: undated })}</p>}
      </div>

      <table className="hidden w-full table-fixed border-collapse md:table">
        <thead>
          <tr>
            {t('calendar.weekdays')
              .split(',')
              .map((name) => (
                <th key={name} scope="col" className="pb-2 text-left text-[13px] font-medium text-gray-600 dark:text-gray-400">
                  {name}
                </th>
              ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]}>
              {week.map((day) => {
                const due = byDay.get(day) ?? [];
                const shown = wide === day ? due : due.slice(0, ROOM);
                return (
                  <td key={day} data-testid={`day-${day}`} className={`h-28 border border-gray-200 p-1.5 align-top dark:border-gray-700 ${day.slice(0, 7) === month ? '' : 'bg-gray-50 dark:bg-gray-900/40'}`}>
                    <div className="flex items-center justify-between">
                      <span
                        className={`text-[13px] tabular-nums ${day === today ? 'rounded-full bg-gray-900 px-2 py-0.5 font-semibold text-white dark:bg-white dark:text-gray-900' : 'text-gray-700 dark:text-gray-300'}`}
                      >
                        {day.slice(0, 7) === month ? Number(day.slice(8)) : shortDay(day, today)}
                      </span>
                      {add(day)}
                    </div>
                    <div className="mt-1 space-y-1">
                      {shown.map(line)}
                      {due.length > shown.length && (
                        <button type="button" onClick={() => setWide(day)} className="px-1.5 text-[13px] font-medium text-blue-700 hover:underline dark:text-blue-300">
                          {t('tasks.rest', { count: due.length - shown.length })}
                        </button>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="divide-y divide-gray-100 dark:divide-gray-700 md:hidden">
        {weeks
          .flat()
          .filter((day) => day.slice(0, 7) === month && (byDay.has(day) || day === today))
          .map((day) => (
            <li key={day} className="flex gap-3 py-2">
              <span className={`w-12 shrink-0 pt-1 text-sm tabular-nums ${day === today ? 'font-bold text-gray-900 dark:text-white' : 'text-gray-600 dark:text-gray-400'}`}>
                {shortDay(day, today)}
              </span>
              <div className="min-w-0 flex-1 space-y-1">{(byDay.get(day) ?? []).map(line)}</div>
              {add(day)}
            </li>
          ))}
      </ul>
    </div>
  );
};

export default TaskMonth;
