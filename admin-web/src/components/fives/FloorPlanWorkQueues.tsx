/**
 * The two work lists under the 5S floor plan (STATUS P2-14, split out of FiveSFloorPlanSetup).
 *
 * FloorPlanRolloutQueue: the areas still short of their 5S setup, most urgent first, each with the one thing to do
 * next. FloorPlanAuditWalk: the route an auditor walks, overdue areas first, for people who run audits.
 *
 * Both only show and report: the editor works out the lists (floorPlanRules: getZoneActionItems,
 * getAuditWalkStatus) and does what a button asks - select the area on the plan, raise a task, export a CSV.
 */
import React from 'react';
import { ArrowRight, CalendarCheck, CheckCircle2, ClipboardList, Download, ListChecks, MousePointer2, UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import { FiveSZone } from '../../types/fiveS.types';
import { AuditWalkStatus } from './floorPlanFormats';
import { stageKeys } from './floorPlanRules';
import { dayOfStamp } from '../../utils/localDay';

/** Only the first few rows are listed; the CSV export carries all of them. */
const ROLLOUT_ROWS = 6;
const WALK_ROWS_WHEN_NOTHING_DUE = 5;

/** An area's code and name as a link that selects it on the plan, with its owner under it. */
const AreaLink: React.FC<{ zone: FiveSZone; onSelect: (zoneId: string) => void }> = ({ zone, onSelect }) => {
  const { t } = useTranslation();
  return (
    <div>
      <button
        type="button"
        className="text-left font-medium text-blue-600 hover:text-blue-700 dark:text-blue-300"
        onClick={() => onSelect(zone.id)}
      >
        {zone.code} - {zone.name}
      </button>
      <div className="mt-1 text-xs text-gray-500">{zone.ownerName || t('fiveS.ui.unassigned')}</div>
    </div>
  );
};

/** The panel's title row: an icon and a name on the left, a count and the buttons on the right. */
const PanelHeader: React.FC<{ icon: React.ElementType; title: string; count: string; children: React.ReactNode }> = ({
  icon: Icon,
  title,
  count,
  children,
}) => (
  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-700">
    <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
      <Icon className="h-4 w-4" />
      {title}
    </div>
    <div className="flex flex-wrap items-center justify-end gap-2">
      <span className="text-xs text-gray-500">{count}</span>
      {children}
    </div>
  </div>
);

export interface RolloutItem {
  zone: FiveSZone;
  /** The first thing still missing, already in the reader's words. */
  nextAction: string;
  priority: 'high' | 'medium';
  dueDate: string;
}

export interface FloorPlanRolloutQueueProps {
  items: RolloutItem[];
  /** Areas whose current stage is complete and can move to the next. */
  readyCount: number;
  onSelect: (zoneId: string) => void;
  onExport: () => void;
  /** Left out for whoever may not change the plan. */
  onAdvanceReady?: () => void;
  /** Both left out for whoever may not give people work. */
  onCreateTasks?: () => void;
  onCreateTask?: (zone: FiveSZone) => void;
}

export const FloorPlanRolloutQueue: React.FC<FloorPlanRolloutQueueProps> = ({
  items,
  readyCount,
  onSelect,
  onExport,
  onAdvanceReady,
  onCreateTasks,
  onCreateTask,
}) => {
  const { t } = useTranslation();
  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700" data-testid="five-s-rollout-queue">
      <PanelHeader
        icon={ClipboardList}
        title={t('fiveS.ui.rolloutQueue')}
        count={t('fiveS.ui.rolloutQueueCount', { open: items.length, ready: readyCount })}
      >
        <Button variant="outline" size="sm" icon={Download} onClick={onExport} disabled={!items.length} type="button">
          {t('fiveS.ui.exportQueue')}
        </Button>
        {onAdvanceReady && (
          <Button variant="outline" size="sm" icon={ArrowRight} onClick={onAdvanceReady} disabled={!readyCount} type="button">
            {t('fiveS.ui.advanceReady')}
          </Button>
        )}
        {onCreateTasks && (
          <Button variant="outline" size="sm" icon={ListChecks} onClick={onCreateTasks} disabled={!items.length} type="button">
            {t('fiveS.ui.createQueueTasks')}
          </Button>
        )}
      </PanelHeader>
      <div className="divide-y divide-gray-200 dark:divide-gray-700">
        {items.slice(0, ROLLOUT_ROWS).map((item) => (
          <div key={item.zone.id} className="grid gap-3 px-4 py-3 md:grid-cols-[minmax(160px,1fr)_minmax(200px,1.4fr)_auto]">
            <AreaLink zone={item.zone} onSelect={onSelect} />
            <div>
              <div className="text-sm text-gray-800 dark:text-gray-100">{item.nextAction}</div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                <span>{t(`fiveS.stage.${stageKeys[item.zone.stage]}`)}</span>
                <span>{t('fiveS.inspector.due', { date: item.dueDate })}</span>
                <span className={item.priority === 'high' ? 'font-semibold text-red-700' : 'font-semibold text-amber-700'}>
                  {t(`actions.priority.${item.priority}`)}
                </span>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" size="sm" icon={MousePointer2} onClick={() => onSelect(item.zone.id)} type="button">
                {t('fiveS.ui.select')}
              </Button>
              {onCreateTask && (
                <Button variant="outline" size="sm" icon={ClipboardList} onClick={() => onCreateTask(item.zone)} type="button">
                  {t('fiveS.ui.task')}
                </Button>
              )}
            </div>
          </div>
        ))}
        {!items.length && <div className="px-4 py-6 text-sm text-gray-500">{t('fiveS.ui.noRolloutActions')}</div>}
      </div>
      {items.length > ROLLOUT_ROWS && (
        <div className="border-t border-gray-200 px-4 py-2 text-xs text-gray-500 dark:border-gray-700">
          {t('fiveS.inspector.firstActions')}
        </div>
      )}
    </div>
  );
};

export interface WalkItem {
  zone: FiveSZone;
  timing: { status: AuditWalkStatus; dueDate: string; daysUntil: number };
}

export interface FloorPlanAuditWalkProps {
  /** Every area in walking order (overdue first); see the editor's auditWalkItems. */
  items: WalkItem[];
  /** Areas whose audit is due now, which the task button raises tasks for. */
  dueCount: number;
  onSelect: (zoneId: string) => void;
  onExport: () => void;
  onCreateTasks: () => void;
  /** Makes the area the location of the audit being filled in. */
  onAudit: (zone: FiveSZone) => void;
  onWalked: (zone: FiveSZone) => void;
}

/** The colour of a walk status's badge: red overdue, blue today, amber this week, grey later. */
const statusClass: Record<AuditWalkStatus, string> = {
  overdue: 'bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-300',
  due_today: 'bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-300',
  upcoming: 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300',
  scheduled: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300',
};

export const FloorPlanAuditWalk: React.FC<FloorPlanAuditWalkProps> = ({
  items,
  dueCount,
  onSelect,
  onExport,
  onCreateTasks,
  onAudit,
  onWalked,
}) => {
  const { t } = useTranslation();
  const count = (status: AuditWalkStatus) => items.filter((item) => item.timing.status === status).length;
  const summary = { overdue: count('overdue'), dueToday: count('due_today'), upcoming: count('upcoming'), scheduled: count('scheduled') };
  // The areas to walk now; when nothing is due, the next few, so the list is never empty while areas exist.
  const active = items.filter((item) => item.timing.status !== 'scheduled');
  const rows = active.length ? active : items.slice(0, WALK_ROWS_WHEN_NOTHING_DUE);

  const tiles: Array<{ label: string; value: number; border: string; caption: string; figure: string }> = [
    { label: t('fiveS.ui.overdue'), value: summary.overdue, border: 'border-red-200 dark:border-red-900/70', caption: 'text-red-700 dark:text-red-300', figure: 'text-red-700 dark:text-red-300' },
    { label: t('fiveS.ui.dueToday'), value: summary.dueToday, border: 'border-blue-200 dark:border-blue-900/70', caption: 'text-blue-600 dark:text-blue-300', figure: 'text-blue-700 dark:text-blue-300' },
    { label: t('fiveS.ui.next7Days'), value: summary.upcoming, border: 'border-amber-200 dark:border-amber-900/70', caption: 'text-amber-700 dark:text-amber-300', figure: 'text-amber-700 dark:text-amber-300' },
    { label: t('fiveS.ui.scheduled'), value: summary.scheduled, border: 'border-gray-200 dark:border-gray-700', caption: 'text-gray-500', figure: 'text-gray-900 dark:text-white' },
  ];

  return (
    <div className="overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700" data-testid="five-s-audit-walk">
      <PanelHeader
        icon={CalendarCheck}
        title={t('fiveS.ui.auditWalk')}
        count={t('fiveS.ui.auditWalkCount', { overdue: summary.overdue, due: summary.dueToday, upcoming: summary.upcoming })}
      >
        <Button variant="outline" size="sm" icon={Download} onClick={onExport} type="button">
          {t('fiveS.ui.exportWalk')}
        </Button>
        <Button variant="outline" size="sm" icon={ClipboardList} onClick={onCreateTasks} disabled={!dueCount} type="button">
          {t('fiveS.ui.auditTasks')}
        </Button>
      </PanelHeader>
      <div className="grid gap-3 border-b border-gray-200 p-4 dark:border-gray-700 md:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className={`rounded-lg border p-3 text-sm ${tile.border}`}>
            <div className={`text-xs ${tile.caption}`}>{tile.label}</div>
            <div className={`mt-1 text-xl font-semibold ${tile.figure}`}>{tile.value}</div>
          </div>
        ))}
      </div>
      <div className="divide-y divide-gray-200 dark:divide-gray-700">
        {rows.map((item, index) => (
          <div key={item.zone.id} className="grid gap-3 px-4 py-3 md:grid-cols-[64px_minmax(160px,1fr)_minmax(180px,1fr)_auto]">
            <div className="text-sm font-semibold text-gray-900 dark:text-white">#{index + 1}</div>
            <AreaLink zone={item.zone} onSelect={onSelect} />
            <div>
              <div className="text-sm text-gray-800 dark:text-gray-100">
                {item.timing.dueDate} / {t(`fiveS.ui.${item.zone.auditFrequency}`)}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full px-2 py-1 font-medium ${statusClass[item.timing.status]}`}>
                  {t(`fiveS.walk.${item.timing.status}`, { days: Math.abs(item.timing.daysUntil) })}
                </span>
                <span className="text-gray-500">
                  {t('fiveS.ui.labelLastAudit')} {dayOfStamp(item.zone.lastAuditAt) || '-'}
                </span>
                <span className="text-gray-500">
                  {t('fiveS.ui.colScore')} {item.zone.lastAuditScore === undefined ? '-' : `${item.zone.lastAuditScore}%`}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="ghost" size="sm" icon={UserCheck} onClick={() => onAudit(item.zone)} type="button">
                {t('fiveS.ui.audit')}
              </Button>
              <Button variant="outline" size="sm" icon={CheckCircle2} onClick={() => onWalked(item.zone)} type="button">
                {t('fiveS.ui.walked')}
              </Button>
            </div>
          </div>
        ))}
        {!items.length && <div className="px-4 py-6 text-sm text-gray-500">{t('fiveS.ui.noAreasForWalk')}</div>}
      </div>
    </div>
  );
};
