/**
 * /wall - the morning meeting on a television (from pages/HuddlePage.tsx, for whoever runs it): three figures that
 * can be read from across the room, five things to settle, what stands in the way and how the areas stand. It has no
 * menu around it, is always dark, and what is decided is saved from the screen itself. The records are read again
 * every two minutes (useHuddle), the rules are components/huddle/wall.ts. `?department=` narrows it like the meeting.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Maximize2, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { AUDIT_PASSING_SCORE } from '../components/charts/palette';
import { useHuddle } from '../components/huddle/useHuddle';
import { areasInOrder, wallDecisions } from '../components/huddle/wall';
import WallBlockers from '../components/huddle/WallBlockers';
import WallDecisions from '../components/huddle/WallDecisions';
import { wallButton, wallPanel } from '../components/huddle/wallStyles';
import { useAuth } from '../contexts/AuthContext';
import { isDemoMode } from '../services/api';
import { Blocker, blockersService } from '../services/blockers.service';
import { memberName } from '../types/people.types';

/** As many areas as stand in one row on the wall. */
const AREAS_SHOWN = 8;
const NAMES_SHOWN = 3;

const WallPage: React.FC = () => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const [search] = useSearchParams();
  const departmentId = search.get('department') ?? '';
  const { figures, tasks, plans, members, departments, people, today, readAt, known, stale, load } = useHuddle(departmentId);
  /** Null until read: the screen does not say that nothing is in the way before it knows. */
  const [blockers, setBlockers] = useState<Blocker[] | null>(null);
  const [blockersFailed, setBlockersFailed] = useState(false);
  /** Settled in this meeting: they do not come back as the next thing to settle. */
  const [settled, setSettled] = useState<ReadonlySet<string>>(new Set());

  // With the rest, so another manager's blocker appears here too.
  useEffect(() => {
    let current = true;
    blockersService
      .list()
      .then((value) => {
        if (!current) return;
        setBlockers(value ?? []);
        setBlockersFailed(false);
      })
      .catch(() => current && setBlockersFailed(true));
    return () => {
      current = false;
    };
  }, [readAt]);

  const nameOf = useCallback(
    (id?: string) => {
      const member = members.find((candidate) => candidate.id === id);
      return member ? memberName(member) : t('huddle.nobody');
    },
    [members, t],
  );

  const inScope = people ? tasks.filter((task) => task.assigneeId && people.has(task.assigneeId)) : tasks;
  const areas = areasInOrder(plans, departmentId);
  const dueNames = [...new Set(figures.dueToday.map((task) => nameOf(task.assigneeId)))];
  const lateHolders = new Set(figures.late.map((task) => task.assigneeId).filter(Boolean)).size;
  const [year, month, day] = today.split('-').map(Number);

  // A figure whose list has not been read is a dash with nothing said under it, never a nought.
  const cards = [
    { key: 'late', list: 'tasks' as const, value: figures.late.length, bad: figures.late.length > 0, note: figures.late.length ? t('wall.lateWith', { count: lateHolders }) : t('wall.noneLate') },
    { key: 'below', list: 'plans' as const, value: figures.belowStandard.length, bad: figures.belowStandard.length > 0, note: t('wall.ofAreas', { count: areas.length }) },
    {
      key: 'today',
      list: 'tasks' as const,
      value: figures.dueToday.length,
      bad: false,
      note: dueNames.length > NAMES_SHOWN ? t('wall.andMore', { names: dueNames.slice(0, NAMES_SHOWN).join(', '), count: dueNames.length - NAMES_SHOWN }) : dueNames.join(', ') || t('wall.noneToday'),
    },
  ];

  const leave = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  };

  return (
    <main className="flex min-h-screen flex-col gap-[1.1em] bg-gray-900 p-[1.6em] text-white" style={{ fontSize: 'clamp(15px, 1.25vw, 48px)' }} data-testid="wall">
      <header className="flex flex-wrap items-center gap-x-[1.2em] gap-y-3">
        <h1 className="text-[2em] font-bold leading-tight">{t('huddle.title')}</h1>
        <p className="text-[1.17em] text-gray-300">
          {t('wall.day', { month, day, weekday: t(`dashboard.weekday.${new Date(year, month - 1, day).getDay()}`).toLowerCase() })}
          {' · '}
          {departments.find((department) => department.id === departmentId)?.name ?? t('wall.everyUnit')}
        </p>
        {isDemoMode() && <p className="rounded-lg bg-amber-200 px-[0.6em] py-[0.15em] font-semibold text-amber-950">{t('wall.demo')}</p>}
        <div className="ml-auto flex flex-wrap gap-3">
          <button type="button" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)} className={wallButton()}>
            <Maximize2 aria-hidden="true" className="h-[1.1em] w-[1.1em]" />
            {t('huddle.fullScreen')}
          </button>
          <Link to="/huddle" onClick={leave} className={wallButton()}>
            <X aria-hidden="true" className="h-[1.1em] w-[1.1em]" />
            {t('common.close')}
          </Link>
        </div>
      </header>

      {(stale || blockersFailed) && (
        <p role="alert" className="rounded-2xl bg-amber-200 px-[1em] py-[0.5em] text-[1.17em] font-semibold text-amber-950">
          {t('huddle.notAllRead')}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col gap-[1.1em] xl:flex-row">
        <ul className="flex flex-col gap-[0.8em] sm:flex-row xl:w-[17.5em] xl:shrink-0 xl:flex-col">
          {cards.map(({ key, list, value, bad, note }) => (
            <li key={key} className={`${wallPanel} flex flex-1 flex-col justify-center`} data-testid={`wall-${key}`}>
              <p className="text-[1.17em] font-medium">{t(`wall.${key}`, { standard: AUDIT_PASSING_SCORE })}</p>
              <p className={`my-1 text-[4.3em] font-bold leading-none tabular-nums ${bad ? 'text-red-300' : ''}`}>{known.has(list) ? value : '–'}</p>
              <p className="text-gray-300">{known.has(list) && note}</p>
            </li>
          ))}
        </ul>

        <WallDecisions
          decisions={wallDecisions(inScope, today, settled)}
          known={known.has('tasks')}
          people={members
            .filter((member) => member.isActive && member.role !== 'viewer')
            .map((member) => ({ id: member.id, name: memberName(member) }))
            .sort((a, b) => a.name.localeCompare(b.name))}
          nameOf={nameOf}
          today={today}
          canDecide={hasPermission('tasks:create')}
          onSettled={(taskId) => {
            setSettled((before) => new Set(before).add(taskId));
            void load();
          }}
        />

        <WallBlockers blockers={blockers} departmentId={departmentId} places={areas.map((zone) => zone.name)} onChange={setBlockers} />
      </div>

      {areas.length > 0 && (
        <ul aria-label={t('wall.areas')} className="grid grid-cols-2 gap-[0.6em] sm:grid-cols-4 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none">
          {areas.slice(0, AREAS_SHOWN).map((zone) => {
            const below = zone.lastAuditScore! < AUDIT_PASSING_SCORE;
            return (
              <li key={zone.id} className={`min-w-0 rounded-2xl px-[0.6em] py-[0.6em] ${below ? 'bg-red-900' : 'bg-gray-800'}`}>
                <span className="block truncate">{zone.name}</span>
                <span className="flex items-center gap-[0.2em] text-[1.9em] font-bold leading-tight tabular-nums">
                  {zone.lastAuditScore}
                  {below && <AlertTriangle role="img" aria-label={t('wall.belowMark', { standard: AUDIT_PASSING_SCORE })} className="h-[0.7em] w-[0.7em] text-red-200" />}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
};

export default WallPage;
