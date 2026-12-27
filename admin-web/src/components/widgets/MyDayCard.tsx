/**
 * "Хийх зүйл" on the home page: my work in the order it needs me (myDay.ts), each line finished where it stands, and
 * a box at the top that puts a line on my own list. A 5S check that is due has a "Check" button instead of a tick,
 * because walking the area is what finishes it. A title opens the task (/tasks/:id).
 *
 * The records come from useHomeDay, shared with the day's log beside it: a task ticked off here is offered there.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Check, ClipboardCheck, Plus, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useSaveFailure } from '../../hooks/useSaveFailure';
import { operationsService } from '../../services/operations.service';
import { WorkTask } from '../../types/operations.types';
import { localDay } from '../../utils/localDay';
import { buttonClass } from '../common/buttonStyles';
import Panel from '../common/Panel';
import { raisedTitle } from '../common/raisedText';
import { areaName } from '../fives/areas';
import { zonePath } from '../fives/zoneLink';
import { DayGroupKey, DayLine, dueInWords, groupMyDay } from './myDay';
import type { ChangeHome, HomeDay, HomeFailures } from './useHomeDay';

/** Lines shown under a heading before "show the rest". */
const SHOWN = 6;

const headingTone: Record<DayGroupKey, string> = {
  late: 'text-red-700 dark:text-red-300',
  today: 'text-gray-700 dark:text-gray-300',
  upcoming: 'text-gray-700 dark:text-gray-300',
  underWay: 'text-gray-700 dark:text-gray-300',
  noDate: 'text-gray-700 dark:text-gray-300',
};

interface MyDayCardProps {
  day: HomeDay;
  failed: HomeFailures;
  change: ChangeHome;
}

const MyDayCard: React.FC<MyDayCardProps> = ({ day, failed, change }) => {
  const { t } = useTranslation();
  const { user, hasPermission } = useAuth();
  const notSaved = useSaveFailure();
  const [title, setTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<Set<DayGroupKey>>(new Set());

  if (!user?.id || !day.tasks) return null;

  const today = localDay();
  const groups = groupMyDay(day.tasks, day.plans ?? [], user.id, today);
  const projectName = (id?: string) => day.projects?.find((project) => project.id === id)?.name;

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    const wanted = title.trim();
    if (wanted.length < 2 || adding) return;
    setAdding(true);
    try {
      const task = await operationsService.createOwnTask(wanted);
      change('tasks', (tasks) => [task, ...tasks]);
      setTitle('');
    } catch (error) {
      // What was typed stays in the box, to be sent again.
      notSaved(error);
    } finally {
      setAdding(false);
    }
  };

  const put = (task: WorkTask) => change('tasks', (tasks) => tasks.map((each) => (each.id === task.id ? task : each)));

  // Ticked off on screen at once - and into the day's log - then put back if the server says no.
  const finish = async (task: WorkTask) => {
    const finished: WorkTask = { ...task, status: 'done', completedAt: new Date().toISOString() };
    put(finished);
    try {
      put({ ...finished, ...(await operationsService.updateTask(task.id, { status: 'done' })) });
    } catch (error) {
      put(task);
      notSaved(error);
    }
  };

  const remove = async (task: WorkTask) => {
    change('tasks', (tasks) => tasks.filter((each) => each.id !== task.id));
    try {
      await operationsService.removeOwnTask(task.id);
    } catch (error) {
      change('tasks', (tasks) => [task, ...tasks]);
      notSaved(error);
    }
  };

  /** Under the title: the project, else where the work came from. */
  const about = (task: WorkTask) => projectName(task.projectId) ?? (task.sourceType ? t(`tasks.source.${task.sourceType}`) : '');

  const row = (line: DayLine) => {
    const late = Boolean(line.due) && line.due < today;
    const due = dueInWords(line.due, today, t);
    const text = 'line-clamp-2 break-words text-base font-medium text-gray-900 group-hover:underline dark:text-white';
    const small = 'block truncate text-sm text-gray-600 dark:text-gray-400';
    // The title keeps this much room; on a phone what stands beside it moves under it.
    const title = 'group min-w-0 flex-1 basis-[180px]';
    const beside = 'flex items-center gap-2 pl-[52px] sm:pl-0';
    const when = due && (
      <span className={`whitespace-nowrap text-sm font-semibold ${late ? 'text-red-700 dark:text-red-300' : 'text-gray-600 dark:text-gray-400'}`}>
        {due}
      </span>
    );

    if (line.kind === 'check') {
      const { planId, zone } = line.area;
      const to = zonePath(planId, zone.id);
      return (
        <li key={line.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 border-t border-gray-100 py-2 pl-2.5 pr-5 dark:border-gray-700">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center text-blue-700 dark:text-blue-300">
            <ClipboardCheck className="h-6 w-6" aria-hidden="true" />
          </span>
          <Link to={to} className={title}>
            <span className={text}>{areaName(line.area)}</span>
            <span className={small}>{t(`myDay.check.${zone.auditFrequency}`)}</span>
          </Link>
          <div className={beside}>
            {when}
            <Link to={to} className={buttonClass({ variant: 'outline', size: 'touch' })} aria-label={t('myDay.checkArea', { area: areaName(line.area) })}>
              {t('myDay.checkNow')}
            </Link>
          </div>
        </li>
      );
    }

    const name = raisedTitle(line.task, t);
    return (
      <li key={line.key} className="flex flex-wrap items-center gap-x-2 border-t border-gray-100 py-2 pl-2.5 pr-5 dark:border-gray-700">
        <button
          type="button"
          onClick={() => void finish(line.task)}
          aria-label={t('myDay.markDone', { title: name })}
          className="group/tick flex h-11 w-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-full border-2 border-gray-400 text-transparent transition-colors group-hover/tick:border-green-600 group-hover/tick:text-green-600 dark:border-gray-500">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
        <Link to={`/tasks/${line.task.id}`} className={title}>
          <span className={text}>{name}</span>
          {about(line.task) && <span className={small}>{about(line.task)}</span>}
        </Link>
        {when && <div className={beside}>{when}</div>}
        {line.task.sourceType === 'self' && (
          <button
            type="button"
            onClick={() => void remove(line.task)}
            aria-label={t('myDay.remove', { title: name })}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
          >
            <X className="h-[18px] w-[18px]" aria-hidden="true" />
          </button>
        )}
      </li>
    );
  };

  return (
    <Panel
      id="my-day"
      title={t('myDay.title')}
      data-testid="my-day"
      action={
        <Link to="/tasks" className="text-[15px] font-medium text-blue-700 hover:underline dark:text-blue-300">
          {t('myDay.allWork')}
        </Link>
      }
    >
      {hasPermission('tasks:create-own') && (
        <form onSubmit={add} className="px-5 pb-1.5" data-testid="add-own-task">
          <label className="flex min-h-[46px] items-center gap-2.5 rounded-lg border border-gray-300 px-3.5 text-gray-600 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/30 dark:border-gray-600 dark:text-gray-400">
            <Plus className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
            <input
              type="text"
              value={title}
              maxLength={200}
              onChange={(event) => setTitle(event.target.value)}
              aria-label={t('myDay.addLabel')}
              placeholder={t('myDay.addPlaceholder')}
              className="min-w-0 flex-1 border-0 bg-transparent py-2 text-[15px] text-gray-900 placeholder:text-gray-500 focus:outline-none dark:text-white dark:placeholder:text-gray-400"
            />
            {title.trim().length >= 2 && (
              <button type="submit" disabled={adding} className="shrink-0 py-2 text-[15px] font-semibold text-blue-700 hover:underline disabled:opacity-50 dark:text-blue-300">
                {t('myDay.add')}
              </button>
            )}
          </label>
        </form>
      )}
      {groups.map((group) => {
        const shown = open.has(group.key) ? group.lines : group.lines.slice(0, SHOWN);
        return (
          <section key={group.key} data-testid={`my-day-${group.key}`} aria-label={t(`myDay.group.${group.key}`)}>
            <h3 className={`px-5 pb-1.5 pt-4 text-sm font-semibold ${headingTone[group.key]}`}>
              {t(`myDay.group.${group.key}`)} {group.lines.length}
            </h3>
            <ul>{shown.map(row)}</ul>
            {shown.length < group.lines.length && (
              <button
                type="button"
                onClick={() => setOpen((current) => new Set(current).add(group.key))}
                className="min-h-[44px] w-full border-t border-gray-100 px-5 text-left text-[15px] font-medium text-blue-700 hover:underline dark:border-gray-700 dark:text-blue-300"
              >
                {t('common.showRest', { count: group.lines.length - shown.length })}
              </button>
            )}
          </section>
        );
      })}
      {failed.has('plans') && (
        <p role="alert" className="px-5 pt-3 text-sm text-amber-800 dark:text-amber-300">
          {t('myDay.checksNotRead')}
        </p>
      )}
      {/* An area to check may still be on its way: the day is called clear only once the areas are read. */}
      {day.plans && !groups.length && (
        <p className="px-5 pt-3 text-[15px] text-gray-600 dark:text-gray-400" data-testid="my-day-clear">
          {t('myDay.clear')}
        </p>
      )}
      <div className="h-2.5" />
    </Panel>
  );
};

export default MyDayCard;
