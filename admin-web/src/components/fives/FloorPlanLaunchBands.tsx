/**
 * Two bands of the 5S floor plan editor (FiveSFloorPlanSetup), moved out of
 * it so the editor keeps the state and these only lay it out:
 *
 * - FloorPlanLaunchChecklist: how far the plan is from being rolled out
 *   (mapped, owned, listed, standardised, audited), with the buttons that turn
 *   what is missing into tasks.
 * - FloorPlanAreaFilters: which areas the tables below show, and the area
 *   register download for what is shown.
 */
import React from 'react';
import { AlertTriangle, CheckCircle2, ClipboardList, Download, ListChecks } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import { TeamUser, memberName } from '../../types/people.types';
import { fieldClass } from './floorPlanPresets';
import { ZoneStatusFilter } from './floorPlanRules';

/** One step towards rollout, worked out by the editor from the plan's readiness. */
export interface LaunchStep {
  title: string;
  complete: boolean;
  progress: string;
  detail: string;
}

interface LaunchChecklistProps {
  steps: LaunchStep[];
  readiness: { rate: number };
  showAuditControls: boolean;
  createRedTagTasks: () => void;
  createAuditDueTasks: () => void;
  createLaunchTasks: () => void;
  /** Whether the reader may give people work; without it only the state of the setup is shown. */
  canRaiseTasks?: boolean;
}

export const FloorPlanLaunchChecklist: React.FC<LaunchChecklistProps> = ({
  steps: launchSteps,
  readiness,
  showAuditControls,
  createRedTagTasks,
  createAuditDueTasks,
  createLaunchTasks,
  canRaiseTasks = true,
}) => {
  const { t } = useTranslation();

  return (
    <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-medium text-gray-900 dark:text-white">
          <ListChecks className="h-4 w-4" />
          {t('fiveS.ui.launchChecklist')}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-xs font-medium text-gray-500">{t('fiveS.ui.setupReady', { rate: readiness.rate })}</span>
          {canRaiseTasks && (
          <>
          <Button variant="outline" size="sm" icon={AlertTriangle} onClick={createRedTagTasks} type="button">
            {t('fiveS.ui.redTagTasks')}
          </Button>
          {showAuditControls && (
            <Button variant="outline" size="sm" icon={ClipboardList} onClick={createAuditDueTasks} type="button">
              {t('fiveS.ui.auditTasks')}
            </Button>
          )}
          <Button variant="outline" size="sm" icon={ListChecks} onClick={createLaunchTasks} type="button">
            {t('fiveS.ui.createLaunchTasks')}
          </Button>
          </>
          )}
        </div>
      </div>
      <div className={`grid gap-2 ${showAuditControls ? 'md:grid-cols-5' : 'md:grid-cols-4'}`}>
        {launchSteps.map((step) => (
          <div
            key={step.title}
            className="rounded-md border border-gray-200 px-3 py-2 text-sm dark:border-gray-700"
          >
            <div className="flex items-start justify-between gap-2">
              <span className="font-medium text-gray-800 dark:text-gray-100">{step.title}</span>
              <CheckCircle2
                className={`h-4 w-4 flex-none ${step.complete ? 'text-green-700' : 'text-gray-300 dark:text-gray-600'}`}
              />
            </div>
            <div className="mt-2 text-lg font-semibold text-gray-900 dark:text-white">{step.progress}</div>
            <div className="mt-1 truncate text-xs text-gray-500" title={step.detail}>
              {step.detail}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface AreaFiltersProps {
  statusFilter: ZoneStatusFilter;
  setStatusFilter: (value: ZoneStatusFilter) => void;
  statusOptions: Array<{ value: ZoneStatusFilter; key: string }>;
  ownerFilter: string;
  setOwnerFilter: (value: string) => void;
  users: TeamUser[];
  shown: number;
  total: number;
  downloadAreaRegisterCsv: () => void;
}

export const FloorPlanAreaFilters: React.FC<AreaFiltersProps> = ({
  statusFilter,
  setStatusFilter,
  statusOptions: visibleZoneStatusOptions,
  ownerFilter,
  setOwnerFilter,
  users,
  shown,
  total,
  downloadAreaRegisterCsv,
}) => {
  const { t } = useTranslation();

  return (
    <div className="grid gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700 md:grid-cols-[1fr_1fr_auto]">
      <label className="block text-sm text-gray-600 dark:text-gray-400">
        {t('fiveS.inspector.areaStatus')}
        <select className={fieldClass} value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as ZoneStatusFilter)}>
          {visibleZoneStatusOptions.map((option) => (
            <option key={option.value} value={option.value}>
              {t(`fiveS.filter.${option.key}`)}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm text-gray-600 dark:text-gray-400">
        {t('fiveS.inspector.owner')}
        <select className={fieldClass} value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)}>
          <option value="all">{t('fiveS.ui.allOwners')}</option>
          <option value="unassigned">{t('fiveS.ui.unassigned')}</option>
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {memberName(user)}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-end">
        <Button fullWidth variant="outline" icon={Download} onClick={downloadAreaRegisterCsv} type="button">
          {t('fiveS.ui.exportRegister')}
        </Button>
      </div>
      <div className="text-xs text-gray-500 md:col-span-3">
        {t('fiveS.ui.showingAreas', { shown, total })}
      </div>
    </div>
  );
};
