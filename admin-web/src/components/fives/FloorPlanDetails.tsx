/**
 * The plan's own details above the canvas: which floor is open (with add and
 * remove), the floor, map and site names, and the plan's width in metres,
 * which sets its scale.
 *
 * Rendered by `FiveSFloorPlanSetup`, which owns the plan; every edit comes back
 * as a partial plan through `onChange`, and the editor applies it with its
 * undo history and autosave.
 */
import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { FiveSLayoutPlan } from '../../types/fiveS.types';
import { fieldClass } from './floorPlanPresets';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './floorPlanGeometry';
import { toMetres } from './floorPlanScale';

type PlanDetailsChange = Partial<Pick<FiveSLayoutPlan, 'floor' | 'name' | 'site' | 'metresPerUnit'>>;

interface FloorPlanDetailsProps {
  plan: FiveSLayoutPlan;
  plans: FiveSLayoutPlan[];
  /** Metres per canvas unit, as the editor has resolved it for this plan. */
  metresPerUnit: number;
  onOpenPlan: (id: string) => void;
  /** Left out for whoever may not add, or remove, a floor. */
  onAddPlan?: () => void;
  onRemovePlan?: () => void;
  onChange: (change: PlanDetailsChange) => void;
  /** Whether the reader may change the plan; without it the fields only show what is stored. */
  canEdit?: boolean;
}

const FloorPlanDetails: React.FC<FloorPlanDetailsProps> = ({
  plan,
  plans,
  metresPerUnit,
  onOpenPlan,
  onAddPlan,
  onRemovePlan,
  onChange,
  canEdit = true,
}) => {
  const { t } = useTranslation();

  return (
    <div className="grid gap-3 md:grid-cols-3">
      {/*
        Which floor is on the canvas. A building has a plan per floor, and
        without this the editor could only ever open the first one — which
        is what it did when an organization was allowed exactly one plan.
      */}
      <label className="block text-sm text-gray-600 dark:text-gray-400">
        {t('fiveS.planPicker')}
        <div className="mt-1 flex gap-2">
          <select
            className={fieldClass}
            value={plan.id}
            onChange={(event) => onOpenPlan(event.target.value)}
          >
            {plans.map((item) => (
              <option key={item.id} value={item.id}>
                {[item.site, item.floor, item.name].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
          {onAddPlan && (
          <button
            type="button"
            aria-label={t('fiveS.planAdd')}
            title={t('fiveS.planAdd')}
            className="rounded-lg border border-gray-300 px-3 text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
            onClick={onAddPlan}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
          )}
          {onRemovePlan && (
          <button
            type="button"
            aria-label={t('fiveS.planRemove')}
            title={t('fiveS.planRemove')}
            disabled={plans.length < 2}
            className="rounded-lg border border-gray-300 px-3 text-gray-700 hover:bg-gray-100 disabled:opacity-40 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
            onClick={onRemovePlan}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </button>
          )}
        </div>
      </label>

      <label className="block text-sm text-gray-600 dark:text-gray-400">
        {t('fiveS.floorName')}
        <input
          className={fieldClass}
          readOnly={!canEdit}
          value={plan.floor ?? ''}
          placeholder={t('fiveS.floorPlaceholder')}
          onChange={(event) => onChange({ floor: event.target.value })}
        />
      </label>

      <label className="block text-sm text-gray-600 dark:text-gray-400">
        {t('fiveS.mapName')}
        <input
          className={fieldClass}
          readOnly={!canEdit}
          value={plan.name}
          onChange={(event) => onChange({ name: event.target.value })}
        />
      </label>
      <label className="block text-sm text-gray-600 dark:text-gray-400">
        {t('fiveS.siteName')}
        <input
          className={fieldClass}
          readOnly={!canEdit}
          value={plan.site}
          onChange={(event) => onChange({ site: event.target.value })}
        />
      </label>
      {/*
        The scale used to be free text — `1 square = 1 meter`, a note to
        the reader that no code could act on. It is a number now, and
        everything that shows a size reads it.
      */}
      <label className="block text-sm text-gray-600 dark:text-gray-400">
        {t('fiveS.planWidth')}
        <input
          className={fieldClass}
          readOnly={!canEdit}
          min={1}
          step={0.5}
          type="number"
          value={Number(toMetres(CANVAS_WIDTH, metresPerUnit).toFixed(1))}
          onChange={(event) => {
            const metres = Number(event.target.value);
            if (!(metres > 0)) return;

            // Said as the width of the whole plan, because that is a
            // number somebody knows about their building. One unit in
            // metres is not.
            onChange({ metresPerUnit: metres / CANVAS_WIDTH });
          }}
        />
        <span className="mt-1 block text-xs text-gray-500">
          {t('fiveS.planSize', {
            width: toMetres(CANVAS_WIDTH, metresPerUnit).toFixed(1),
            height: toMetres(CANVAS_HEIGHT, metresPerUnit).toFixed(1),
          })}
        </span>
      </label>
    </div>
  );
};

export default FloorPlanDetails;
