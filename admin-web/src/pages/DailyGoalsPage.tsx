/**
 * /goals - today's personal goals: add, tick off, review past days.
 *
 * The same goals are added and ticked off on the phone (mobile goals_screen, the same /daily-goals route), so the
 * list is read again whenever the tab comes back into view and once a minute while it is open; without that, a goal
 * written on the phone never appeared on a page that was already open.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, CheckCircle2, Circle, Plus, Target } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import EmptyState from '../components/common/EmptyState';
import Input from '../components/common/Input';
import { productivityService } from '../services/productivity.service';
import { DailyGoal } from '../types/productivity.types';
import { localDay } from '../utils/localDay';

const today = () => localDay();

/** How often an open, visible page reads the goals again (ProgressBoardPage refreshes the same way). */
export const GOALS_REFRESH_MS = 60_000;

const DailyGoalsPage: React.FC = () => {
  const { t } = useTranslation();
  const [goals, setGoals] = useState<DailyGoal[]>([]);
  const [title, setTitle] = useState('');
  const [goalDate, setGoalDate] = useState(today());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Counts saves (add, tick off). A read that started before the latest save answers with a list that may lack it,
  // so that answer is dropped instead of making a goal just added vanish until the next refresh.
  const writes = useRef(0);

  /**
   * Reads every goal. Only the first read reports a failure: a later one that fails keeps the list on screen rather
   * than blanking what somebody is looking at over a hiccup.
   */
  const loadGoals = useCallback(
    async (isActive: () => boolean, firstRead: boolean) => {
      const writesAtStart = writes.current;
      try {
        const data = await productivityService.getGoals();
        if (isActive() && writes.current === writesAtStart) setGoals(data);
      } catch {
        if (isActive() && firstRead) setError(t('goals.loadFailed'));
      } finally {
        if (isActive()) setLoading(false);
      }
    },
    [t],
  );

  useEffect(() => {
    let active = true;
    const isActive = () => active;

    loadGoals(isActive, true);

    // Coming back to the tab - typically from the phone - is when somebody expects to see what they just added.
    const onVisible = () => {
      if (document.visibilityState === 'visible') loadGoals(isActive, false);
    };
    const timer = window.setInterval(onVisible, GOALS_REFRESH_MS);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadGoals]);

  const stats = useMemo(() => {
    const currentDate = today();
    const todayGoals = goals.filter((goal) => goal.date === currentDate);
    const carryOverGoals = goals.filter((goal) => goal.date < currentDate && !goal.completed);
    const completedToday = todayGoals.filter((goal) => goal.completed).length;
    const completedAll = goals.filter((goal) => goal.completed).length;

    return {
      todayGoals,
      carryOverGoals,
      completedToday,
      completedAll,
      rate: todayGoals.length ? Math.round((completedToday / todayGoals.length) * 100) : 0,
    };
  }, [goals]);

  const createGoal = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim() || saving) return;

    setSaving(true);
    setError(null);
    writes.current += 1;

    try {
      const goal = await productivityService.createGoal({
        title: title.trim(),
        date: goalDate || today(),
        completed: false,
      });
      setGoals((current) => [goal, ...current]);
      setTitle('');
      setGoalDate(today());
    } catch {
      setError(t('goals.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const toggleGoal = async (goal: DailyGoal) => {
    setError(null);
    writes.current += 1;

    try {
      const updated = await productivityService.updateGoal(goal.id, { completed: !goal.completed });
      setGoals((current) => current.map((item) => (item.id === goal.id ? updated : item)));
    } catch {
      setError(t('goals.updateFailed'));
    }
  };

  const renderGoal = (goal: DailyGoal) => {
    const Icon = goal.completed ? CheckCircle2 : Circle;

    return (
      <button
        key={goal.id}
        type="button"
        onClick={() => toggleGoal(goal)}
        className="flex w-full items-center gap-3 rounded-lg border border-gray-200 p-3 text-left transition hover:bg-gray-50 dark:border-gray-700 dark:hover:bg-gray-800"
      >
        <Icon className={goal.completed ? 'h-5 w-5 text-green-700' : 'h-5 w-5 text-gray-400'} />
        <span className="min-w-0 flex-1">
          <span className={goal.completed ? 'block text-sm text-gray-500 line-through' : 'block text-sm font-medium text-gray-900 dark:text-white'}>
            {goal.title}
          </span>
          <span className="mt-1 flex items-center gap-1 text-xs text-gray-500">
            <CalendarDays className="h-3.5 w-3.5" />
            {goal.date}
          </span>
        </span>
      </button>
    );
  };

  const recentGoals = goals
    .filter((goal) => goal.date !== today())
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 6);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('goals.title')}</h1>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          {t('goals.subtitle')}
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t('goals.todayGoals')}</div>
          <div className="mt-2 text-3xl font-semibold">{stats.todayGoals.length}</div>
        </Card>
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t('goals.completedToday')}</div>
          <div className="mt-2 text-3xl font-semibold">{stats.completedToday}</div>
        </Card>
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t('goals.completionRate')}</div>
          <div className="mt-2 text-3xl font-semibold">{stats.rate}%</div>
        </Card>
        <Card>
          <div className="text-sm text-gray-600 dark:text-gray-400">{t('goals.carryOver')}</div>
          <div className="mt-2 text-3xl font-semibold">{stats.carryOverGoals.length}</div>
        </Card>
      </div>

      <Card title={t('goals.newGoal')}>
        <form onSubmit={createGoal} className="grid items-end gap-3 md:grid-cols-[1fr_180px_auto]">
          <Input
            label={t('goals.goalTitle')}
            placeholder={t('goals.goalTitle')}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Input
            label={t('goals.goalDate')}
            type="date"
            value={goalDate}
            onChange={(event) => setGoalDate(event.target.value)}
          />
          <Button type="submit" icon={Plus} loading={saving}>
            {t('goals.addGoal')}
          </Button>
        </form>
      </Card>

      {loading ? (
        <Card loading>
          <div />
        </Card>
      ) : (
        <div className="grid gap-6 xl:grid-cols-3">
          <Card title={t('goals.today')}>
            <div className="space-y-3">
              {stats.todayGoals.length ? (
                stats.todayGoals.map(renderGoal)
              ) : (
                <EmptyState
                  icon={Target}
                  title={t('goals.emptyTitle')}
                  description={t('goals.emptyDescription')}
                />
              )}
            </div>
          </Card>

          <Card title={t('goals.carryOver')}>
            <div className="space-y-3">
              {stats.carryOverGoals.length ? (
                stats.carryOverGoals.map(renderGoal)
              ) : (
                <p className="text-sm text-gray-600 dark:text-gray-400">{t('goals.noCarryOver')}</p>
              )}
            </div>
          </Card>

          <Card title={t('goals.recentGoals')}>
            <div className="space-y-3">
              {recentGoals.length ? (
                recentGoals.map(renderGoal)
              ) : (
                <p className="text-sm text-gray-600 dark:text-gray-400">{t('goals.noOtherGoals')}</p>
              )}
            </div>
          </Card>
        </div>
      )}

      {!loading && goals.length > 0 && (
        <Card title={t('goals.progressSnapshot')}>
          <div className="flex flex-col gap-3 text-sm text-gray-600 dark:text-gray-400 sm:flex-row sm:items-center sm:justify-between">
            <span>
              {t('goals.doneOfTotal', { done: stats.completedAll, total: goals.length })}
            </span>
            <span className="font-medium text-gray-900 dark:text-white">
              {t('goals.overall', { percent: goals.length ? Math.round((stats.completedAll / goals.length) * 100) : 0 })}
            </span>
          </div>
          <div className="mt-3 h-2 rounded-full bg-gray-100 dark:bg-gray-700">
            <div
              className="h-2 rounded-full bg-green-600"
              style={{ width: `${goals.length ? Math.round((stats.completedAll / goals.length) * 100) : 0}%` }}
            />
          </div>
        </Card>
      )}
    </div>
  );
};

export default DailyGoalsPage;
