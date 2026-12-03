import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import Card from '../components/common/Card';
import KpiCard from '../components/widgets/KpiCard';
import MyDayCard from '../components/widgets/MyDayCard';
import QuickActions from '../components/widgets/QuickActions';
import SetupChecklist from '../components/setup/SetupChecklist';
import WeekReminder from '../components/widgets/WeekReminder';
import SusReminder from '../components/widgets/SusReminder';
import RoleHome from '../components/people/RoleHome';
import DashboardCustomizer from '../components/widgets/DashboardCustomizer';
import { completeLayout, SPAN_CLASS, visibleWidgets, widthOf, WidgetId, WidgetPlace } from '../components/widgets/dashboardLayout';
import { dashboardLayoutService } from '../services/dashboardLayout.service';
import { runsOthersWork } from '../components/layout/navigation';
import { useAuth } from '../contexts/AuthContext';
import { actionText } from '../components/common/actionText';
import { actionService } from '../services/action.service';
import { operationsService } from '../services/operations.service';
import { ActionItem } from '../types/action.types';
import { OperationsSummary } from '../types/operations.types';

/** `on_hold` → `statusOnHold`, the key the projects page already words it with. */
const projectStatusKey = (status: string) =>
  `projects.status${status
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('')}`;

/** Morning, afternoon or evening, by the clock of whoever is reading. */
const greetingKey = (hour: number) => (hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening');

const OperationsDashboardPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, hasPermission } = useAuth();
  // The organization's totals answer a manager's question. Somebody on the
  // floor opens this page to see their own day, and the figures only push it
  // down the screen.
  const manager = runsOthersWork(user?.roles || []);
  const now = new Date();
  const firstName = (user?.name || '').split(' ')[0];
  const [summary, setSummary] = useState<OperationsSummary | null>(null);
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // The person's own order of widgets (M10); the page's default until theirs arrives, and when it cannot be read.
  const [layout, setLayout] = useState<WidgetPlace[]>(() => completeLayout(null));
  const [arranging, setArranging] = useState(false);

  const userId = user?.id;
  const canReview = hasPermission('deliverables:review');
  useEffect(() => {
    let active = true;

    const loadDashboard = async () => {
      try {
        const [summaryData, actionItems] = await Promise.all([
          operationsService.getSummary(),
          actionService.getActionItems({ id: userId, canReview }),
        ]);

        if (!active) return;
        setSummary(summaryData);
        setActions(actionItems);
      } catch {
        if (active) setError(t('dashboard.loadFailed'));
      } finally {
        if (active) setLoading(false);
      }
    };

    loadDashboard();

    return () => {
      active = false;
    };
    // t is stable; reloading on a language change is not wanted.
  }, [userId, canReview]);

  useEffect(() => {
    let active = true;
    dashboardLayoutService
      .mine()
      .then((saved) => active && setLayout(saved))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [userId]);

  const highPriorityActions = actions.filter((item) => item.priority === 'high');

  // Each widget the home page can draw (M10). Which ones this person can have is decided here, by role; the
  // layout only orders and hides them. Loading and errors are not widgets: they always show.
  const isAdmin = (user?.roles || []).some((role) => role === 'admin' || role === 'super_admin');
  const available = (id: WidgetId) => (id === 'figures' || id === 'recent' ? manager : id === 'setup' ? isAdmin : true);
  const widgets: Record<WidgetId, React.ReactNode> = {
    quickActions: <QuickActions />,
    weekReminder: <WeekReminder />,
    susReminder: <SusReminder />,
    // Until the organization is set up, that is the first thing an administrator does.
    setup: <SetupChecklist hideWhenDone />,
    myDay: <MyDayCard />,
    // What depends on the role (M14): my card; directives for a manager; the big picture for the boss.
    roleHome: <RoleHome />,
    figures: (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5" data-testid="organization-figures">
        <KpiCard title={t('dashboard.projects')} value={summary?.totals.projects || 0} description={t('dashboard.trackedProjects')} />
        <KpiCard title={t('dashboard.tasks')} value={summary?.totals.tasks || 0} description={t('dashboard.totalWorkItems')} />
        <KpiCard
          title={t('dashboard.completion')}
          value={`${summary?.kpis.taskCompletionRate || 0}%`}
          description={t('dashboard.taskCompletionRate')}
          trend={t('dashboard.monthlyKpi')}
          trendType="up"
        />
        <KpiCard title={t('dashboard.hours')} value={summary?.totals.totalHours || 0} description={t('dashboard.trackedHours')} />
        <KpiCard
          title={t('dashboard.auditScore')}
          value={`${summary?.kpis.averageAuditScore || 0}%`}
          description={t('dashboard.auditRunsCount', { count: summary?.totals.auditRuns || 0 })}
        />
      </div>
    ),
    actionCenter: (
      <Card
        title={`${t('dashboard.actionCenter')} (${actions.length})`}
        subtitle={t('dashboard.highPriorityAttention', { count: highPriorityActions.length })}
        actions={<Link className="text-sm font-medium text-blue-600" to="/notifications">{t('dashboard.viewAll')}</Link>}
      >
        <div className="grid gap-3 lg:grid-cols-3">
          {actions.slice(0, 6).map((item) => (
            <Link
              key={item.id}
              className="rounded-lg border border-gray-200 p-4 transition-colors hover:border-blue-300 hover:bg-blue-50 dark:border-gray-700 dark:hover:bg-blue-950/30"
              to={item.path}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700 dark:bg-gray-900 dark:text-gray-300">
                  {actionText(item, t).type}
                </span>
                <span className={item.priority === 'high' ? 'text-xs font-semibold text-red-600' : 'text-xs font-semibold text-yellow-700'}>
                  {actionText(item, t).priority}
                </span>
              </div>
              <div className="mt-2 font-medium text-gray-900 dark:text-white">{actionText(item, t).message}</div>
              <div className="mt-1 text-sm text-gray-500">{actionText(item, t).meta}</div>
            </Link>
          ))}
          {!actions.length && <p className="text-sm text-gray-500">{t('dashboard.noOpenActions')}</p>}
        </div>
      </Card>
    ),
    recent: (
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title={t('dashboard.recentProjects')}>
          <div className="space-y-3">
            {summary?.recent.projects.map((project) => (
              <div key={project.id} className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-gray-900 dark:text-white">{project.name}</div>
                    <div className="text-sm text-gray-500">
                      {t(projectStatusKey(project.status), { defaultValue: project.status })}
                    </div>
                  </div>
                  <div className="text-lg font-semibold text-blue-600">{project.progress}%</div>
                </div>
                <div className="mt-3 h-2 rounded-full bg-gray-100 dark:bg-gray-700">
                  <div className="h-2 rounded-full bg-blue-600" style={{ width: `${project.progress}%` }} />
                </div>
              </div>
            ))}
            {!summary?.recent.projects.length && (
              <p className="text-sm text-gray-500">{t('dashboard.noProjectsYet')}</p>
            )}
          </div>
        </Card>

        <Card title={t('dashboard.recentWorkLogs')}>
          <div className="space-y-3">
            {summary?.recent.workLogs.map((log) => (
              <div key={log.id} className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <div className="font-medium text-gray-900 dark:text-white">{log.logDate}</div>
                  <div className="text-sm text-gray-500">{t('profile.hoursValue', { hours: log.hours })}</div>
                </div>
                <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{log.summary}</p>
              </div>
            ))}
            {!summary?.recent.workLogs.length && (
              <p className="text-sm text-gray-500">{t('dashboard.noWorkLogsYet')}</p>
            )}
          </div>
        </Card>

        <Card title={t('dashboard.recentAudits')}>
          <div className="space-y-3">
            {summary?.recent.auditRuns?.map((run) => (
              <div key={run.id} className="rounded-lg border border-gray-200 p-4 dark:border-gray-700">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium text-gray-900 dark:text-white">{run.location || t('actions.auditRun')}</div>
                    <div className="text-sm text-gray-500">{t(`actions.status.${run.status}`, { defaultValue: run.status })}</div>
                  </div>
                  <div className="text-lg font-semibold text-blue-600">{run.score}%</div>
                </div>
              </div>
            ))}
            {!summary?.recent.auditRuns?.length && (
              <p className="text-sm text-gray-500">{t('dashboard.noAuditsYet')}</p>
            )}
          </div>
        </Card>
      </div>
    ),
  };

  const saveLayout = async (next: WidgetPlace[]) => setLayout(await dashboardLayoutService.save(next));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
            {firstName
              ? t(`dashboard.greeting.${greetingKey(now.getHours())}`, { name: firstName })
              : t('dashboard.title')}
          </h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            {/* Worded here rather than by the browser, which has no Mongolian
                month or day names and printed the date in English. */}
            {t('dashboard.date', {
              weekday: t(`dashboard.weekday.${now.getDay()}`),
              year: now.getFullYear(),
              month: i18n.language === 'mn' ? now.getMonth() + 1 : now.toLocaleDateString('en-GB', { month: 'long' }),
              day: now.getDate(),
            })}
          </p>
        </div>
        <button
          type="button"
          className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-600 dark:text-gray-300 dark:hover:bg-gray-800"
          aria-expanded={arranging}
          onClick={() => setArranging((open) => !open)}
        >
          {t('dashboard.arrange.open')}
        </button>
      </div>

      {arranging && (
        <DashboardCustomizer layout={layout} available={available} onSave={saveLayout} onClose={() => setArranging(false)} />
      )}

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {loading && (
        <Card loading>
          <div />
        </Card>
      )}

      {/* Stacked on a phone; from a large screen up each widget takes the share of three columns the person chose.
          A widget with nothing to show today leaves no empty cell (empty:hidden). */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3" data-testid="dashboard-grid">
        {visibleWidgets(layout, available).map((id) => (
          <div key={id} className={`min-w-0 empty:hidden ${SPAN_CLASS[widthOf(layout, id)]}`}>
            {widgets[id]}
          </div>
        ))}
      </div>
    </div>
  );
};

export default OperationsDashboardPage;
