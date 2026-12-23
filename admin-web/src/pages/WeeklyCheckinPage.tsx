/**
 * /weekly - the user's weekly check-in (K6) and the team's progress board.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, ListChecks } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import Textarea from '../components/common/Textarea';
import { raisedTitle } from '../components/common/raisedText';
import { localDay } from '../components/progress/progressBoard';
import { useAuth } from '../contexts/AuthContext';
import { useSaveFailure } from '../hooks/useSaveFailure';
import { useUnsavedWarning } from '../hooks/useUnsavedWarning';
import { addDays, checkinService, mondayOf, WeeklyCheckin } from '../services/checkin.service';
import { operationsService } from '../services/operations.service';
import { peopleService } from '../services/people.service';
import { WorkTask } from '../types/operations.types';
import { TeamUser, memberName } from '../types/people.types';
import { dropDraft, keepDraft, readDraft } from '../utils/drafts';
import { dayOfStamp, stampDayTime } from '../utils/localDay';

const empty = { progress: '', plans: '', problems: '', feeling: null as number | null, shareFeeling: false };

const draftOf = (week: string) => `weekly:${week}`;
const isSame = (a: typeof empty, b: typeof empty) => (Object.keys(empty) as (keyof typeof empty)[]).every((key) => a[key] === b[key]);

/**
 * The week, in three parts: what got done, what is next, what is in the way.
 *
 * Weekdone's PPP, written on Friday in two minutes. What got done can be
 * filled from the tasks finished that week, so the page asks for the part
 * only the person knows - the plan and the problem. Somebody who runs the
 * work sees the team's weeks with the problems first, and who has not
 * written one yet.
 */
const WeeklyCheckinPage: React.FC = () => {
  const { t } = useTranslation();
  const { hasPermission, user } = useAuth();
  const canSeeTeam = hasPermission('checkins:team');
  const notSaved = useSaveFailure();

  const [week, setWeek] = useState(() => mondayOf(localDay(new Date())));
  const [mine, setMine] = useState(empty);
  // What the server has for the week, to tell what is typed and not saved.
  const [stored, setStored] = useState(empty);
  const [restored, setRestored] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The week whose saved copy has arrived. Until it has, the form waits: typing
  // into it first had the late answer overwrite what was typed.
  const [loadedWeek, setLoadedWeek] = useState<string | null>(null);
  const [tasks, setTasks] = useState<WorkTask[]>([]);
  const [team, setTeam] = useState<WeeklyCheckin[]>([]);
  const [members, setMembers] = useState<TeamUser[]>([]);

  const weekEnd = addDays(week, 6);
  const thisWeek = mondayOf(localDay(new Date()));

  useEffect(() => {
    let active = true;
    setSavedAt(null);
    setLoadedWeek(null);
    setLoadFailed(false);
    setRestored(false);
    checkinService
      .getMine(week)
      .then((checkin) => {
        if (!active) return;
        const onServer = checkin
          ? {
              progress: checkin.progress,
              plans: checkin.plans,
              problems: checkin.problems,
              feeling: checkin.feeling ?? null,
              shareFeeling: !!checkin.shareFeeling,
            }
          : empty;
        const draft = readDraft<typeof empty>(draftOf(week));
        const unsaved = draft && !isSame(draft, onServer) ? draft : null;
        setStored(onServer);
        setMine(unsaved ?? onServer);
        setRestored(Boolean(unsaved));
        setSavedAt(checkin?.updatedAt ?? null);
        setLoadedWeek(week);
      })
      .catch(() => {
        // The form stays shut: opened empty, it was typed into and saved over everything written before.
        if (active) setLoadFailed(true);
      });
    if (canSeeTeam) {
      checkinService
        .getTeam(week)
        .then((items) => active && setTeam(items ?? []))
        .catch(() => active && setTeam([]));
    }
    return () => {
      active = false;
    };
  }, [week, canSeeTeam, attempt]);

  const unsaved = loadedWeek === week && !isSame(mine, stored);
  useUnsavedWarning(unsaved);
  useEffect(() => {
    if (loadedWeek !== week) return;
    if (unsaved) keepDraft(draftOf(week), mine);
    else dropDraft(draftOf(week));
  }, [loadedWeek, week, unsaved, mine]);

  useEffect(() => {
    let active = true;
    operationsService
      .getTasks()
      .then((items) => active && setTasks(items ?? []))
      .catch(() => undefined);
    peopleService
      .getMembers()
      .then((items) => active && setMembers((items ?? []).filter((member) => member.isActive !== false)))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  /** My work finished in the week, as lines to start "progress" from. */
  const finishedThisWeek = useMemo(
    () =>
      tasks.filter((task) => {
        const done = dayOfStamp(task.completedAt) || undefined;
        return task.assigneeId === user?.id && task.status === 'done' && done && done >= week && done <= weekEnd;
      }),
    [tasks, user?.id, week, weekEnd],
  );

  const fillProgress = () =>
    setMine((current) => ({
      ...current,
      progress: [current.progress.trim(), ...finishedThisWeek.map((task) => `- ${raisedTitle(task, t)}`)]
        .filter(Boolean)
        .join('\n'),
    }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const saved = await checkinService.saveMine({ week, ...mine });
      setStored(mine);
      setRestored(false);
      setSavedAt(saved.updatedAt ?? new Date().toISOString());
      setTeam((current) => [...current.filter((item) => item.userId !== saved.userId), saved]);
    } catch (error) {
      notSaved(error);
    } finally {
      setSaving(false);
    }
  };

  const nameOf = (id: string) => {
    const member = members.find((candidate) => candidate.id === id);
    return member ? memberName(member) : t('weekly.someone');
  };

  const withProblems = team.filter((item) => item.problems.trim());
  const notWritten = members.filter((member) => !team.some((item) => item.userId === member.id));

  const fields = [
    { key: 'progress', label: t('weekly.progress'), hint: t('weekly.progressHint') },
    { key: 'plans', label: t('weekly.plans'), hint: t('weekly.plansHint') },
    { key: 'problems', label: t('weekly.problems'), hint: t('weekly.problemsHint') },
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('weekly.title')}</h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-gray-400">{t('weekly.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2" role="group" aria-label={t('weekly.weekLabel')}>
          <Button variant="outline" size="sm" icon={ChevronLeft} type="button" aria-label={t('weekly.previous')} onClick={() => setWeek(addDays(week, -7))} />
          <span className="min-w-[11rem] text-center text-sm font-medium tabular-nums text-gray-900 dark:text-white" data-testid="week">
            {t('weekly.range', { from: week, to: weekEnd })}
          </span>
          <Button
            variant="outline"
            size="sm"
            icon={ChevronRight}
            type="button"
            aria-label={t('weekly.next')}
            disabled={week >= thisWeek}
            onClick={() => setWeek(addDays(week, 7))}
          />
        </div>
      </div>

      <Card title={t('weekly.mineTitle')} subtitle={savedAt ? t('weekly.savedAt', { when: stampDayTime(savedAt) }) : t('weekly.notYet')}>
        {loadFailed && (
          <div role="alert" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
            {t('weekly.loadFailed')}
            <button type="button" className="font-medium underline" onClick={() => setAttempt((current) => current + 1)}>
              {t('common.tryAgain')}
            </button>
          </div>
        )}
        {restored && unsaved && (
          <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900 dark:border-sky-900 dark:bg-sky-950/30 dark:text-sky-100">
            {t('weekly.restored')}
            <button
              type="button"
              className="font-medium underline"
              onClick={() => {
                setMine(stored);
                setRestored(false);
              }}
            >
              {t('weekly.discard')}
            </button>
          </div>
        )}
        <form onSubmit={save} className="space-y-4" data-testid="checkin-form">
          {fields.map((field) => (
            <div key={field.key}>
              <Textarea
                label={field.label}
                placeholder={field.hint}
                rows={field.key === 'problems' ? 2 : 3}
                disabled={loadedWeek !== week}
                value={mine[field.key]}
                onChange={(event) => setMine((current) => ({ ...current, [field.key]: event.target.value }))}
              />
              {field.key === 'progress' && finishedThisWeek.length > 0 && (
                <button
                  type="button"
                  className="mt-1 inline-flex items-center gap-1.5 text-sm font-medium text-blue-700 hover:underline dark:text-blue-300"
                  onClick={fillProgress}
                >
                  <ListChecks className="h-4 w-4" aria-hidden="true" />
                  {t('weekly.fillFromTasks', { count: finishedThisWeek.length })}
                </button>
              )}
            </div>
          ))}
          {/*
            How the week felt (PLAN_V2 M12): optional, the person's own, kept apart from the work pressure the
            system works out. Nobody else sees it unless they tick "share"; it is never used to judge their work.
          */}
          <fieldset className="space-y-2" disabled={loadedWeek !== week}>
            <legend className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('weekly.feeling.label')}</legend>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('weekly.feeling.label')}>
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={mine.feeling === value}
                  aria-label={t(`weekly.feeling.${value}`)}
                  title={t(`weekly.feeling.${value}`)}
                  onClick={() => setMine((current) => ({ ...current, feeling: current.feeling === value ? null : value }))}
                  className={`rounded-full border px-3 py-1 text-lg ${
                    mine.feeling === value ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40' : 'border-gray-300 dark:border-gray-600'
                  }`}
                >
                  {['😞', '🙁', '😐', '🙂', '😄'][value - 1]}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
              <input
                type="checkbox"
                checked={mine.shareFeeling}
                onChange={(event) => setMine((current) => ({ ...current, shareFeeling: event.target.checked }))}
              />
              {t('weekly.feeling.share')}
            </label>
            <p className="text-xs text-gray-500">{t('weekly.feeling.hint')}</p>
          </fieldset>
          <Button type="submit" disabled={saving || loadedWeek !== week}>
            {t('weekly.save')}
          </Button>
        </form>
      </Card>

      {canSeeTeam && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <Card
            title={t('weekly.teamTitle')}
            subtitle={t('weekly.written', { written: team.length, total: Math.max(members.length, team.length) })}
          >
            {withProblems.length > 0 && (
              <section className="mb-5" aria-label={t('weekly.problemsFirst')} data-testid="team-problems">
                <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-red-700 dark:text-red-300">
                  <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                  {t('weekly.problemsFirst')}
                </h3>
                <ul className="space-y-2">
                  {withProblems.map((item) => (
                    <li key={item.userId} className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm dark:border-red-900 dark:bg-red-950/30">
                      <span className="font-medium text-gray-900 dark:text-white">{nameOf(item.userId)}:</span>{' '}
                      <span className="whitespace-pre-line text-gray-800 dark:text-gray-200">{item.problems}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {team.length === 0 ? (
              <p className="text-sm text-gray-600 dark:text-gray-400">{t('weekly.noneYet')}</p>
            ) : (
              <ul className="divide-y divide-gray-200 dark:divide-gray-700" data-testid="team-checkins">
                {team.map((item) => (
                  <li key={item.userId} className="py-3">
                    <div className="font-medium text-gray-900 dark:text-white">{nameOf(item.userId)}</div>
                    <dl className="mt-1 grid gap-2 text-sm sm:grid-cols-2">
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400">{t('weekly.progress')}</dt>
                        <dd className="whitespace-pre-line text-gray-800 dark:text-gray-200">{item.progress || '-'}</dd>
                      </div>
                      <div>
                        <dt className="text-xs font-semibold uppercase tracking-wide text-gray-600 dark:text-gray-400">{t('weekly.plans')}</dt>
                        <dd className="whitespace-pre-line text-gray-800 dark:text-gray-200">{item.plans || '-'}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title={t('weekly.notWrittenTitle')} subtitle={t('weekly.notWrittenSubtitle')}>
            {notWritten.length ? (
              <ul className="space-y-1 text-sm text-gray-800 dark:text-gray-200" data-testid="not-written">
                {notWritten.map((member) => (
                  <li key={member.id}>{memberName(member)}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-gray-600 dark:text-gray-400">{t('weekly.everybodyWrote')}</p>
            )}
          </Card>
        </div>
      )}
    </div>
  );
};

export default WeeklyCheckinPage;
