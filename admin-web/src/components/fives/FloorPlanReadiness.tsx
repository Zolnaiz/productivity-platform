/**
 * How far the 5S setup of a floor plan has got, as a row of figures above the plan (STATUS P2-14, split out of
 * FiveSFloorPlanSetup): areas mapped, how many have an owner, contents and a standard, open red tags, and for
 * people who run audits, the areas due an audit and the areas at risk.
 *
 * The editor counts (its `readiness` memo); this only shows the counts.
 */
import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export interface ReadinessCounts {
  zones: number;
  withOwner: number;
  withContents: number;
  withStandard: number;
  redTags: number;
  auditDue: number;
  riskAreas: number;
}

interface Tile {
  key: string;
  label: string;
  value: number;
  /** Border and text colour: grey for setup, red for red tags, blue for audits, amber for risk. */
  tone: 'plain' | 'red' | 'blue' | 'amber';
  icon?: React.ElementType;
}

const tones: Record<Tile['tone'], { border: string; caption: string; figure: string }> = {
  plain: { border: 'border-gray-200 dark:border-gray-700', caption: 'text-gray-500', figure: 'text-gray-900 dark:text-white' },
  red: { border: 'border-red-200 dark:border-red-900/70', caption: 'text-red-600 dark:text-red-300', figure: 'text-red-700 dark:text-red-300' },
  blue: { border: 'border-blue-200 dark:border-blue-900/70', caption: 'text-blue-700 dark:text-blue-300', figure: 'text-blue-700 dark:text-blue-300' },
  amber: { border: 'border-amber-200 dark:border-amber-900/70', caption: 'text-amber-700 dark:text-amber-300', figure: 'text-amber-700 dark:text-amber-300' },
};

const FloorPlanReadiness: React.FC<{ counts: ReadinessCounts; showAuditControls: boolean }> = ({ counts, showAuditControls }) => {
  const { t } = useTranslation();
  const tiles: Tile[] = [
    { key: 'zones', label: t('fiveS.ui.zones'), value: counts.zones, tone: 'plain' },
    { key: 'owners', label: t('fiveS.ui.owners'), value: counts.withOwner, tone: 'plain' },
    { key: 'contents', label: t('fiveS.ui.contents'), value: counts.withContents, tone: 'plain' },
    { key: 'standards', label: t('fiveS.ui.standards'), value: counts.withStandard, tone: 'plain' },
    { key: 'redTags', label: t('fiveS.ui.redTags'), value: counts.redTags, tone: 'red', icon: AlertTriangle },
    // Audit figures only for those who run audits; to everybody else they are noise about somebody else's job.
    ...(showAuditControls
      ? [
          { key: 'auditDue', label: t('fiveS.ui.auditsDue'), value: counts.auditDue, tone: 'blue' as const },
          { key: 'risk', label: t('fiveS.ui.riskAreas'), value: counts.riskAreas, tone: 'amber' as const },
        ]
      : []),
  ];

  return (
    <div className={`grid gap-4 md:grid-cols-3 ${showAuditControls ? 'xl:grid-cols-7' : 'xl:grid-cols-5'}`} data-testid="five-s-readiness">
      {tiles.map(({ key, label, value, tone, icon: Icon }) => (
        <div key={key} className={`rounded-lg border p-3 ${tones[tone].border}`}>
          <div className={`flex items-center gap-1 text-xs ${tones[tone].caption}`}>
            {Icon && <Icon className="h-3.5 w-3.5" />}
            {label}
          </div>
          <div className={`mt-1 text-2xl font-semibold ${tones[tone].figure}`}>{value}</div>
        </div>
      ))}
    </div>
  );
};

export default FloorPlanReadiness;
