/**
 * /dashboard - "Миний өдөр": the first page after signing in. Everybody has their own work and their day's log on it;
 * whoever runs other people's work has the figures, the decisions waiting for them and the team's load above that.
 *
 * The page asks for the records once (useHomeDay) and hands them to its widgets, so a task ticked off in one is
 * offered in the next. Which widgets show, in what order and how wide is each person's own (dashboardLayout.ts).
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Activity, Lightbulb, Plus, QrCode } from 'lucide-react';
import { buttonClass } from '../components/common/buttonStyles';
import Card from '../components/common/Card';
import MyDayCard from '../components/widgets/MyDayCard';
import DayLogCard from '../components/widgets/DayLogCard';
import WeekCard from '../components/widgets/WeekCard';
import ManagerFigures from '../components/widgets/ManagerFigures';
import DecisionList from '../components/widgets/DecisionList';
import TeamLoadCard from '../components/widgets/TeamLoadCard';
import QuickActions from '../components/widgets/QuickActions';
import SetupChecklist from '../components/setup/SetupChecklist';
import WeekReminder from '../components/widgets/WeekReminder';
import SusReminder from '../components/widgets/SusReminder';
import RoleHome from '../components/people/RoleHome';
import DashboardCustomizer from '../components/widgets/DashboardCustomizer';
import { completeLayout, SPAN_CLASS, visibleWidgets, widthOf, WidgetId, WidgetPlace } from '../components/widgets/dashboardLayout';
import { useHomeDay } from '../components/widgets/useHomeDay';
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

/** What only a manager's page can have. */
const MANAGER_WIDGETS: WidgetId[] = ['figures', 'decisions', 'teamLoad', 'recent'];

const OperationsDashboardPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const { user, hasPermission } = useAuth();
  // The organization's totals answer a manager's question. Somebody on the
  // floor opens this page to see their own day, and the figures only push it
  // down the screen.
  const manager = runsOthersWork(user?.roles || []);
  const now = new Date();
  const firstName = (user?.name || '').split(' ')[0];
  const { day, failed, state, change, assign } = useHomeDay(manager);
  const [summary, setSummary] = useState<OperationsSummary | null>(null);
  const [actions, setActions] = useState<ActionItem[]>([]);
  // The person's own order of widgets (M10); the page's default until theirs arrives, and when it cannot be read.
  const [layout, setLayout] = useState<WidgetPlace[]>(() => completeLayout(null));
  const [arranging, setArranging] = useState(false);

  const userId = user?.id;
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

  // Which widgets this person can have is decided here, by role; the layout only orders and hides them.
  const isAdmin = (user?.roles || []).some((role) => role === 'admin' || role === 'super_admin');
  const available = (id: WidgetId) => (MANAGER_WIDGETS.includes(id) ? manager : id === 'setup' ? isAdmin : true);
  const shown = visibleWidgets(layout, available);

  // These two start hidden and stand on records of their own, so those are asked for only when somebody shows them.
  const showsRecent = shown.includes('recent');
  const showsActions = shown.includes('actionCenter');
  const canReview = hasPermission('deliverables:review');
  useEffect(() => {
    let active = true;
    if (showsRecent) operationsService.getSummary().then((data) => active && setSummary(data)).catch(() => undefined);
    if (showsActions) actionService.getActionItems({ id: userId, canReview }).then((items) => active && setActions(items)).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [showsRecent, showsActions, userId, canReview]);

  const highPriorityActions = actions.filter((item) => item.priority === 'high');

  // Each widget the home page can draw (M10). Loading and errors are not widgets: they always show.
  const widgets: Record<WidgetId, React.ReactNode> = {
    weekReminder: <WeekReminder />,
    susReminder: <SusReminder />,
    // Until the organization is set up, that is the first thing an administrator does.
    setup: <SetupChecklist hideWhenDone />,
    figures: <ManagerFigures day={day} />,
    decisions: <DecisionList day={day} failed={failed} change={change} assign={assign} />,
    teamLoad: <TeamLoadCard day={day} assign={assign} />,
    myDay: <MyDayCard day={day} failed={failed} change={change} />,
    dayLog: (
      <div className="space-y-5 empty:hidden">
        <DayLogCard day={day} change={change} />
        <WeekCard day={day} />
      </div>
    ),
    // What depends on the role (M14): my card; directives for a manager; the big picture for the boss.
    roleHome: <RoleHome />,
    quickActions: <QuickActions />,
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

  // Whose day this is: a manager's figures are the whole organization's, everybody else's are their own, in their unit.
  const unit = day.cards?.find((card) => card.userId === userId)?.department;
  const about = manager
    ? day.cards?.length ? t('dashboard.wholeOrganization', { count: day.cards.length }) : undefined
    : unit?.name;

  const buttons = manager
    ? [
        { to: '/tasks?new=1', icon: Plus, label: t('dashboard.giveWork'), variant: 'outline' as const },
        { to: '/huddle', icon: Activity, label: t('dashboard.openHuddle'), variant: 'primary' as const },
      ]
    : // A viewer may read ideas and areas but not add an idea or check an area, so is not offered either.
      [
        { to: '/ideas', icon: Lightbulb, label: t('dashboard.writeIdea'), variant: 'outline' as const, needs: 'ideas:create' },
        { to: '/fives', icon: QrCode, label: t('dashboard.checkArea'), variant: 'primary' as const, needs: 'audits:create' },
      ].filter(({ needs }) => hasPermission(needs));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-gray-900 dark:text-white">
            {firstName
              ? t(`dashboard.greeting.${greetingKey(now.getHours())}`, { name: firstName })
              : t('dashboard.title')}
          </h1>
          <p className="mt-1.5 text-[15px] text-gray-600 dark:text-gray-400">
            {/* Worded here rather than by the browser, which has no Mongolian
                month or day names and printed the date in English. */}
            {t('dashboard.date', {
              weekday: i18n.language === 'mn' ? t(`dashboard.weekday.${now.getDay()}`).toLowerCase() : t(`dashboard.weekday.${now.getDay()}`),
              month: i18n.language === 'mn' ? now.getMonth() + 1 : now.toLocaleDateString('en-GB', { month: 'long' }),
              day: now.getDate(),
            })}
            {about && ` · ${about}`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            className={buttonClass({ variant: 'ghost', size: 'touch', className: 'max-sm:order-last' })}
            aria-expanded={arranging}
            onClick={() => setArranging((open) => !open)}
          >
            {t('dashboard.arrange.open')}
          </button>
          {buttons.map(({ to, icon: Icon, label, variant }) => (
            <Link key={to} to={to} className={buttonClass({ variant, size: 'touch', className: 'gap-2' })}>
              <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
              {label}
            </Link>
          ))}
        </div>
      </div>

      {arranging && (
        <DashboardCustomizer layout={layout} available={available} onSave={saveLayout} onClose={() => setArranging(false)} />
      )}

      {state === 'failed' && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {t('dashboard.loadFailed')}
        </div>
      )}

      {state === 'loading' && (
        <Card loading>
          <div />
        </Card>
      )}

      {/* Stacked on a phone; from a large screen up each widget takes the share of three columns the person chose.
          A widget with nothing to show today leaves no empty cell (empty:hidden). */}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-3" data-testid="dashboard-grid">
        {shown.map((id) => (
          <div key={id} className={`min-w-0 empty:hidden ${SPAN_CLASS[widthOf(layout, id)]}`}>
            {widgets[id]}
          </div>
        ))}
      </div>
    </div>
  );
};

export default OperationsDashboardPage;
