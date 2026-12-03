/**
 * "My calendar" (PLAN_V2 M3) on the calendar page: everything dated that is mine - tasks and plan steps, directives
 * given to or by me, development goals, pins - for the next week or month, by day, late items marked. From
 * GET /calendar/mine (backend my-calendar.ts); the demo workspace has none.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { get, isDemoMode } from '../../services/api';
import { localDay } from '../../utils/localDay';
import Card from '../common/Card';

export interface CalendarItem {
  id: string;
  kind: 'task' | 'directive' | 'goal' | 'pin' | 'leave';
  date: string;
  title: string;
  done: boolean;
  late: boolean;
  path: string;
  /** Leave only: its last day. */
  until?: string;
}

const kindTone: Record<CalendarItem['kind'], string> = {
  task: 'bg-blue-50 text-blue-800 dark:bg-blue-950/40 dark:text-blue-200',
  directive: 'bg-purple-50 text-purple-800 dark:bg-purple-950/40 dark:text-purple-200',
  goal: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200',
  pin: 'bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-100',
  leave: 'bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200',
};

const addDays = (day: string, days: number) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

const MyCalendar = () => {
  const { t } = useTranslation();
  const [span, setSpan] = useState<7 | 31>(7);
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  const today = localDay();

  useEffect(() => {
    if (isDemoMode()) {
      setItems([]);
      return;
    }
    // Late, unfinished work from the past fortnight stays in view until it is done.
    get<{ items: CalendarItem[] }>(`/calendar/mine?from=${addDays(today, -14)}&to=${addDays(today, span)}`)
      .then((answer) => setItems(answer.items.filter((item) => item.date >= today || item.late)))
      .catch(() => setItems([]));
  }, [span, today]);

  const byDay = useMemo(() => {
    const groups = new Map<string, CalendarItem[]>();
    (items ?? []).forEach((item) => groups.set(item.date, [...(groups.get(item.date) ?? []), item]));
    return [...groups.entries()];
  }, [items]);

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
      <div className="space-y-3" data-testid="my-calendar">
        {byDay.map(([day, rows]) => (
          <div key={day} className="grid gap-2 md:grid-cols-[120px_1fr]">
            <div className={`text-sm font-semibold ${day < today ? 'text-red-700 dark:text-red-400' : 'text-gray-900 dark:text-white'}`}>{day}</div>
            <ul className="space-y-1">
              {rows.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${kindTone[item.kind]}`}>{t(`calendar.kind.${item.kind}`)}</span>
                  <Link to={item.path} className={`hover:underline ${item.done ? 'text-gray-500 line-through' : 'text-gray-900 dark:text-white'}`}>
                    {/* A leave item's title is its kind, worded here; it runs to its last day. */}
                    {item.kind === 'leave' ? `${t(`leave.kind.${item.title}`)} · ${t('leave.until', { day: item.until })}` : item.title}
                  </Link>
                  {item.late && <span className="text-xs font-medium text-red-700 dark:text-red-400">{t('plan.late')}</span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
        {items && !items.length && <p className="text-sm text-gray-600 dark:text-gray-400">{t('calendar.nothingMine')}</p>}
      </div>
    </Card>
  );
};

export default MyCalendar;
