/**
 * The row under the plan details: load or clear the blueprint drawn under the
 * plan, set how strongly it shows, and switch the areas between their own
 * colours and their audit-score colours. While the score colours are on, the
 * legend for them shows underneath.
 *
 * Rendered by `FiveSFloorPlanSetup`, which owns the plan, the hidden file input
 * and the colour mode; the zone layer paints with the same `auditBands`.
 */
import React from 'react';
import { Trash2, Upload } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import { AUDIT_PASSING_SCORE, AUDIT_URGENT_SCORE, auditBands } from '../charts/palette';

export type FloorPlanColorMode = 'plan' | 'condition';

/** What the opacity slider starts at for a plan that never set one. */
export const DEFAULT_BLUEPRINT_OPACITY = 0.55;

interface FloorPlanBlueprintBarProps {
  hasBlueprint: boolean;
  opacity: number | undefined;
  colorMode: FloorPlanColorMode;
  onPickBlueprint: () => void;
  onClearBlueprint: () => void;
  onOpacityChange: (opacity: number) => void;
  onColorModeChange: (mode: FloorPlanColorMode) => void;
  /** Whether the reader may change the plan. The colours are theirs to choose either way: that is not saved. */
  canEdit?: boolean;
}

const FloorPlanBlueprintBar: React.FC<FloorPlanBlueprintBarProps> = ({
  hasBlueprint,
  opacity,
  colorMode,
  onPickBlueprint,
  onClearBlueprint,
  onOpacityChange,
  onColorModeChange,
  canEdit = true,
}) => {
  const { t } = useTranslation();

  // The bands the zone layer paints with, in the order a reader scans them.
  const legend = [
    ['good', t('fiveS.ui.legendPassing', { pass: AUDIT_PASSING_SCORE })],
    ['watch', t('fiveS.ui.legendBelowPass', { urgent: AUDIT_URGENT_SCORE, below: AUDIT_PASSING_SCORE - 1 })],
    ['poor', t('fiveS.ui.legendNeedsAttention', { urgent: AUDIT_URGENT_SCORE })],
    ['none', t('fiveS.ui.legendNotAudited')],
  ] as const;

  return (
    <>
      <div className="grid gap-3 rounded-lg border border-gray-200 p-3 dark:border-gray-700 md:grid-cols-[auto_auto_minmax(180px,1fr)_auto]">
        {canEdit && (
        <>
        <Button variant="outline" icon={Upload} onClick={onPickBlueprint} type="button">
          {t('fiveS.ui.blueprint')}
        </Button>
        <Button variant="outline" icon={Trash2} onClick={onClearBlueprint} disabled={!hasBlueprint} type="button">
          {t('fiveS.ui.clear')}
        </Button>
        <label className="block text-sm text-gray-600 dark:text-gray-400">
          {t('fiveS.inspector.blueprintOpacity')}
          <input
            className="mt-2 w-full accent-blue-500"
            min={0.15}
            max={1}
            step={0.05}
            type="range"
            value={opacity ?? DEFAULT_BLUEPRINT_OPACITY}
            onChange={(event) => onOpacityChange(Number(event.target.value))}
          />
        </label>
        </>
        )}
        <label className="flex items-center gap-2 self-end rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-300">
          <input
            className="h-4 w-4 rounded border-gray-300 text-blue-600"
            type="checkbox"
            checked={colorMode === 'condition'}
            onChange={(event) => onColorModeChange(event.target.checked ? 'condition' : 'plan')}
          />
          {t('fiveS.ui.colourByScore')}
        </label>
      </div>

      {colorMode === 'condition' && (
        <div
          role="group"
          aria-label={t('fiveS.ui.colorLegend')}
          className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-gray-200 px-3 py-2 text-xs text-gray-600 dark:border-gray-700 dark:text-gray-300"
        >
          {legend.map(([band, label]) => (
            <span key={band} className="flex items-center gap-2">
              <span className="h-3 w-3 rounded-full" style={{ backgroundColor: auditBands[band] }} aria-hidden="true" />
              {label}
            </span>
          ))}
        </div>
      )}
    </>
  );
};

export default FloorPlanBlueprintBar;
