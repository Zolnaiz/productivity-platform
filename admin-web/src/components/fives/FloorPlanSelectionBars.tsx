/**
 * The strips above the 5S floor-plan canvas that appear for whatever is in hand (STATUS P2-14, split out of
 * FiveSFloorPlanSetup):
 *
 * - CalibrationBar, while the scale is being measured from a wall of known length;
 * - RoomBar, for a selected room: its name and its area;
 * - OpeningBar, for a selected door or window: its width in metres, hinge side and swing;
 * - ArrangeBar, while several areas are selected: align and distribute them.
 *
 * They show and ask; the editor keeps the plan and decides what a change means (a door too wide for its wall is
 * refused there, not here).
 */
import React from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartVertical,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AlignEdge, DistributeAxis } from './floorPlanSelection';
import { OpeningKind } from './floorPlanOpenings';

const strip = 'flex flex-wrap items-center gap-2 border-b px-3 py-2';
const selectionStrip = `${strip} border-gray-200 bg-blue-50/40 dark:border-gray-700 dark:bg-blue-950/20`;
const title = 'text-xs font-medium text-gray-600 dark:text-gray-300';
const smallButton =
  'rounded-md border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-white disabled:opacity-40 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800';

/**
 * Shown only while measuring. The length is asked for after the line is drawn rather than before, because nobody
 * knows which wall they are going to use until they are looking at the drawing.
 */
export const CalibrationBar: React.FC<{
  /** Whether the line has been drawn, so its length can be asked for. */
  drawn: boolean;
  metres: string;
  onMetres: (value: string) => void;
  onApply: () => void;
}> = ({ drawn, metres, onMetres, onApply }) => {
  const { t } = useTranslation();
  return (
    <div className={`${strip} border-red-200 bg-red-50/60 dark:border-red-900 dark:bg-red-950/20`}>
      <span className="text-xs text-red-800 dark:text-red-300">{drawn ? t('fiveS.calibrateLength') : t('fiveS.calibrateDraw')}</span>
      {drawn && (
        <>
          <input
            autoFocus
            className="w-24 rounded-md border border-red-300 px-2 py-1 text-sm dark:border-red-800 dark:bg-gray-900"
            min={0.1}
            step={0.1}
            type="number"
            aria-label={t('fiveS.calibrateLength')}
            value={metres}
            onChange={(event) => onMetres(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && onApply()}
          />
          <span className="text-xs text-red-800 dark:text-red-300">m</span>
          <button type="button" className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700" onClick={onApply}>
            {t('fiveS.calibrateApply')}
          </button>
        </>
      )}
    </div>
  );
};

/**
 * A selected room: what it measures, and what it is called. The area is not editable and never will be - it is the
 * consequence of where the walls are, and a room whose area could be typed would disagree with its own drawing.
 */
export const RoomBar: React.FC<{
  name: string;
  /** Already formatted, in square metres. */
  area: string;
  onRename: (name: string) => void;
  onDone: () => void;
}> = ({ name, area, onRename, onDone }) => {
  const { t } = useTranslation();
  return (
    <div className={selectionStrip} data-testid="five-s-room-bar">
      <span className={title}>{t('fiveS.room')}</span>
      <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
        {t('fiveS.roomName')}
        <input
          className="w-48 rounded-md border border-gray-300 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-900"
          value={name}
          placeholder={t('fiveS.roomNamePlaceholder')}
          onChange={(event) => onRename(event.target.value)}
        />
      </label>
      <span className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{area}</span>
      <button type="button" className={smallButton} onClick={onDone}>
        {t('fiveS.roomDone')}
      </button>
    </div>
  );
};

/**
 * What a selected door or window can be told, in the units it is actually specified in. A door is ordered at
 * 900 mm, so that is what this asks for - not a percentage of a wall or a number of pixels, which nobody can check
 * against anything. A window has no hinge and no swing.
 */
export const OpeningBar: React.FC<{
  kind: OpeningKind;
  widthMetres: number;
  /** A typed width; only a positive number is passed on, and the editor may still refuse it. */
  onWidth: (metres: number) => void;
  onToggleHinge: () => void;
  onFlip: () => void;
  onRemove: () => void;
}> = ({ kind, widthMetres, onWidth, onToggleHinge, onFlip, onRemove }) => {
  const { t } = useTranslation();
  return (
    <div className={selectionStrip} data-testid="five-s-opening-bar">
      <span className={title}>{t(`fiveS.opening_${kind}`)}</span>
      <label className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-300">
        {t('fiveS.openingWidth')}
        <input
          type="number"
          min={0.1}
          step={0.1}
          className="w-20 rounded-md border border-gray-300 px-2 py-1 text-sm tabular-nums dark:border-gray-600 dark:bg-gray-900"
          value={Number(widthMetres.toFixed(2))}
          onChange={(event) => {
            const metres = Number(event.target.value);
            if (Number.isFinite(metres) && metres > 0) onWidth(metres);
          }}
        />
        m
      </label>
      {kind !== 'window' && (
        <>
          <button type="button" className={smallButton} onClick={onToggleHinge}>
            {t('fiveS.openingHinge')}
          </button>
          <button type="button" className={smallButton} onClick={onFlip}>
            {t('fiveS.openingSide')}
          </button>
        </>
      )}
      <button
        type="button"
        className="rounded-md border border-red-300 px-2 py-1 text-xs text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/30"
        onClick={onRemove}
      >
        {t('fiveS.openingRemove')}
      </button>
      <span className="text-xs text-gray-500 dark:text-gray-400">{t('fiveS.openingDragHint')}</span>
    </div>
  );
};

const alignments: Array<[AlignEdge, typeof AlignLeft]> = [
  ['left', AlignLeft],
  ['centre', AlignCenterHorizontal],
  ['right', AlignRight],
  ['top', AlignStartVertical],
  ['middle', AlignCenterVertical],
  ['bottom', AlignEndVertical],
];
const axes: DistributeAxis[] = ['horizontal', 'vertical'];

/**
 * Only while several areas are selected: aligning one area against itself does nothing, and a row of buttons that
 * never do anything is worse than no row at all. Spacing needs three: with two there is one gap and nothing to even.
 */
export const ArrangeBar: React.FC<{
  count: number;
  onArrange: (action: { align: AlignEdge } | { distribute: DistributeAxis }) => void;
}> = ({ count, onArrange }) => {
  const { t } = useTranslation();
  return (
    <div className={selectionStrip} data-testid="five-s-arrange-bar">
      <span className={title}>{t('fiveS.selectedCount', { count })}</span>
      <div className="flex flex-wrap gap-1">
        {alignments.map(([edge, Icon]) => (
          <button
            key={edge}
            type="button"
            aria-label={t(`fiveS.align.${edge}`)}
            title={t(`fiveS.align.${edge}`)}
            className="rounded-md border border-gray-300 p-1.5 text-gray-700 hover:bg-white dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
            onClick={() => onArrange({ align: edge })}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1">
        {axes.map((axis) => (
          <button key={axis} type="button" className={smallButton} disabled={count < 3} onClick={() => onArrange({ distribute: axis })}>
            {t(`fiveS.distribute.${axis}`)}
          </button>
        ))}
      </div>
    </div>
  );
};
