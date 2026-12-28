import React, { useRef, useState } from 'react';
import { AlertTriangle, CalendarCheck, Lightbulb, Maximize2, MonitorUp, Sunrise, Tag } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import Button from '../components/common/Button';
import Select from '../components/common/Select';
import { raisedTitle } from '../components/common/raisedText';
import GembaAdherence from '../components/huddle/GembaAdherence';
import { AT_RISK_DAYS } from '../components/huddle/huddle';
import { HuddleList, useHuddle } from '../components/huddle/useHuddle';
import { useAuth } from '../contexts/AuthContext';
import { memberName } from '../types/people.types';

/**
 * The morning huddle, on one screen.
 *
 * Ten minutes, standing, at the start of the shift: how yesterday went,
 * what today holds, and what needs somebody to decide - the tiered daily
 * meeting Tervene and Redzone run lean plants on. For one department or
 * everybody, in type big enough to read from across the room, read again
 * every two minutes (components/huddle/useHuddle.ts). Whoever runs it opens
 * the screen for the wall, where things are settled (pages/WallPage.tsx).
 */
const HuddlePage: React.FC = () => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const wall = useRef<HTMLDivElement>(null);

  const [departmentId, setDepartmentId] = useState('');
  const { figures, members, departments, people, today, readAt, known, stale } = useHuddle(departmentId);

  const nameOf = (id?: string) => {
    const member = members.find((candidate) => candidate.id === id);
    return member ? memberName(member) : t('huddle.nobody');
  };

  /** A count, or a dash while the list it stands on has not been read. */
  const count = (list: HuddleList, items: unknown[]) => (known.has(list) ? items.length : '–');

  const fullScreen = () => {
    wall.current?.requestFullscreen?.().catch(() => undefined);
  };

  const panel = 'rounded-xl border border-gray-200 bg-white p-5 dark:border-gray-700 dark:bg-gray-800';
  const heading = 'mb-3 flex items-center gap-2 text-[17px] font-semibold text-gray-900 dark:text-white';
  const big = 'text-4xl font-semibold tabular-nums';
  const line = 'flex items-baseline justify-between gap-3 py-1.5 text-base';

  return (
    <div ref={wall} className="space-y-6 bg-gray-50 dark:bg-gray-900" data-testid="huddle">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">{t('huddle.title')}</h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {t('huddle.subtitle')}
            {readAt && ` · ${t('huddle.readAt', { time: readAt.toTimeString().slice(0, 5) })}`}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-56">
            <Select label={t('huddle.department')} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              <option value="">{t('huddle.everybody')}</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </Select>
          </div>
          <Button variant="outline" icon={Maximize2} type="button" onClick={fullScreen}>
            {t('huddle.fullScreen')}
          </Button>
          {hasPermission('checkins:team') && (
            <Link
              to={departmentId ? `/huddle/wall?department=${departmentId}` : '/huddle/wall'}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
            >
              <MonitorUp className="h-4 w-4" aria-hidden="true" />
              {t('wall.open')}
            </Link>
          )}
        </div>
      </div>

      {stale && (
        <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-base text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100">
          {t('huddle.notAllRead')}
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <section className={panel} aria-labelledby="huddle-yesterday">
          <h2 id="huddle-yesterday" className={heading}>
            <CalendarCheck className="h-5 w-5 text-green-700 dark:text-green-400" aria-hidden="true" />
            {t('huddle.yesterday')}
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className={`${big} text-gray-900 dark:text-white`} data-testid="finished-yesterday">{count('tasks', figures.finishedYesterday)}</div>
              <div className="text-sm text-gray-600 dark:text-gray-400">{t('huddle.tasksFinished')}</div>
            </div>
            <div>
              <div className={`${big} text-gray-900 dark:text-white`}>{figures.averageYesterday === null ? '-' : `${figures.averageYesterday}%`}</div>
              <div className="text-sm text-gray-600 dark:text-gray-400">
                {t('huddle.auditAverage', { count: figures.auditsYesterday.length })}
              </div>
            </div>
          </div>
          <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
            {figures.finishedYesterday.slice(0, 5).map((task) => (
              <li key={task.id} className={line}>
                <span className="truncate text-gray-800 dark:text-gray-200">{raisedTitle(task, t)}</span>
                <span className="shrink-0 text-sm text-gray-600 dark:text-gray-400">{nameOf(task.assigneeId)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={panel} aria-labelledby="huddle-today">
          <h2 id="huddle-today" className={heading}>
            <Sunrise className="h-5 w-5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            {t('huddle.today')}
          </h2>
          <div className={`${big} text-gray-900 dark:text-white`} data-testid="due-today">{count('tasks', figures.dueToday)}</div>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t('huddle.dueToday')}</div>
          <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
            {figures.dueToday.slice(0, 8).map((task) => (
              <li key={task.id} className={line}>
                <span className="truncate text-gray-800 dark:text-gray-200">{raisedTitle(task, t)}</span>
                <span className="shrink-0 text-sm text-gray-600 dark:text-gray-400">{nameOf(task.assigneeId)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={`${panel} border-red-200 dark:border-red-900`} aria-labelledby="huddle-attention">
          <h2 id="huddle-attention" className={heading}>
            <AlertTriangle className="h-5 w-5 text-red-700 dark:text-red-400" aria-hidden="true" />
            {t('huddle.attention')}
          </h2>
          {/* As many side by side as their words have room for: three did not fit a third of a laptop screen. */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(6.5rem,1fr))] gap-4">
            <div>
              <div className={`${big} text-red-700 dark:text-red-300`} data-testid="late">{count('tasks', figures.late)}</div>
              <div className="text-sm text-gray-600 dark:text-gray-400">{t('huddle.late')}</div>
            </div>
            <div>
              <div className={`${big} text-gray-900 dark:text-white`} data-testid="nobody">{count('tasks', figures.nobodyOnIt)}</div>
              <div className="text-sm text-gray-600 dark:text-gray-400">{t('huddle.nobodyOnIt')}</div>
            </div>
            <div>
              <div className={`${big} text-amber-700 dark:text-amber-300`} data-testid="at-risk">{count('tasks', figures.atRisk)}</div>
              <div className="text-sm text-gray-600 dark:text-gray-400">{t('huddle.atRisk', { count: AT_RISK_DAYS })}</div>
            </div>
          </div>
          <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
            {figures.late.slice(0, 6).map((task) => (
              <li key={task.id} className={line}>
                <span className="truncate text-gray-800 dark:text-gray-200">{raisedTitle(task, t)}</span>
                <span className="shrink-0 text-sm text-red-700 dark:text-red-300">
                  {nameOf(task.assigneeId)} · {task.dueDate?.slice(5, 10)}
                </span>
              </li>
            ))}
            {figures.atRisk.slice(0, 4).map((task) => (
              <li key={task.id} className={line}>
                <span className="truncate text-gray-800 dark:text-gray-200">{raisedTitle(task, t)}</span>
                <span className="shrink-0 text-sm text-amber-700 dark:text-amber-300">
                  {nameOf(task.assigneeId)} · {task.dueDate?.slice(5, 10)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className={`grid gap-5 ${hasPermission('gemba:walk') ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        <section className={panel} aria-labelledby="huddle-fives">
          <h2 id="huddle-fives" className={heading}>
            <Tag className="h-5 w-5 text-red-700 dark:text-red-400" aria-hidden="true" />
            {t('huddle.fiveS')}
          </h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <div className={`${big} text-gray-900 dark:text-white`} data-testid="below-standard">{count('plans', figures.belowStandard)}</div>
              <div className="text-sm text-gray-600 dark:text-gray-400">{t('huddle.belowStandard')}</div>
            </div>
            <div>
              <div className={`${big} text-gray-900 dark:text-white`} data-testid="open-tags">{count('plans', figures.openRedTags)}</div>
              <div className="text-sm text-gray-600 dark:text-gray-400">{t('huddle.openRedTags')}</div>
            </div>
          </div>
          <ul className="mt-3 divide-y divide-gray-100 dark:divide-gray-700">
            {figures.belowStandard.slice(0, 5).map((zone) => (
              <li key={zone.id} className={line}>
                <span className="truncate text-gray-800 dark:text-gray-200">
                  {zone.code} - {zone.name}
                </span>
                <span className="shrink-0 font-semibold tabular-nums text-red-700 dark:text-red-300">{zone.lastAuditScore}%</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={panel} aria-labelledby="huddle-voices">
          <h2 id="huddle-voices" className={heading}>
            <Lightbulb className="h-5 w-5 text-amber-700 dark:text-amber-400" aria-hidden="true" />
            {t('huddle.voices')}
          </h2>
          {figures.noCheckin.length > 0 && (
            <p className="mb-3 text-base text-gray-700 dark:text-gray-300" data-testid="no-checkin">
              <span className="font-medium">{t('huddle.noCheckin', { count: figures.noCheckin.length })}:</span>{' '}
              {figures.noCheckin.map((member) => memberName(member)).join(', ')}
            </p>
          )}
          {known.has('ideas') && (known.has('checkins') || !hasPermission('checkins:team')) && figures.problems.length === 0 && figures.ideasWaiting.length === 0 && (
            <p className="text-base text-gray-600 dark:text-gray-400">{t('huddle.nothingRaised')}</p>
          )}
          <ul className="space-y-2" data-testid="voices">
            {figures.problems.map((checkin) => (
              <li key={`p-${checkin.userId}`} className="rounded-lg bg-red-50 px-3 py-2 text-base dark:bg-red-950/30">
                <span className="font-medium text-gray-900 dark:text-white">{nameOf(checkin.userId)}:</span>{' '}
                <span className="text-gray-800 dark:text-gray-200">{checkin.problems}</span>
              </li>
            ))}
            {figures.ideasWaiting.map((idea) => (
              <li key={`i-${idea.id}`} className="rounded-lg bg-amber-50 px-3 py-2 text-base dark:bg-amber-950/30">
                <span className="font-medium text-gray-900 dark:text-white">{t('huddle.idea')}:</span>{' '}
                <span className="text-gray-800 dark:text-gray-200">{idea.title}</span>
              </li>
            ))}
          </ul>
        </section>

        {hasPermission('gemba:walk') && (
          <GembaAdherence
            today={today}
            readAt={readAt}
            people={people}
            nameOf={nameOf}
            className={panel}
            headingClassName={heading}
          />
        )}
      </div>
    </div>
  );
};

export default HuddlePage;
