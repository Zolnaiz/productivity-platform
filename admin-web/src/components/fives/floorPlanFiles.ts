/**
 * What can be taken away from the floor plan: its registers as CSV, the drawing as SVG, the whole plan as a backup, and
 * the printed zone labels.
 *
 * The editor (FiveSFloorPlanSetup) hands over the plan and the lists as they are on screen and shows what `say` is
 * given. The rows are worded in floorPlanRegisters.ts and the files saved by floorPlanExport.ts and utils/csvFile.ts.
 */
import type { RefObject } from 'react';
import type { TFunction } from 'i18next';
import { fiveSLayoutService } from '../../services/fiveSLayout.service';
import { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';
import { downloadCsv } from '../../utils/csvFile';
import { fileStem, repaintForPaper, saveFile } from './floorPlanExport';
import { CANVAS_HEIGHT, CANVAS_WIDTH } from './floorPlanGeometry';
import {
  areaRegisterCsvRows,
  auditWalkCsvRows,
  redTagRegisterCsvRows,
  rolloutQueueCsvRows,
  zoneLabelCsvRows,
  zoneLabelSheet,
} from './floorPlanRegisters';
import { ZoneAction } from './floorPlanRules';
import { CanvasColours, canvasColours } from './floorPlanTheme';

interface PlanFileSources {
  plan: FiveSLayoutPlan | null;
  /** The drawing as it is on screen. */
  canvas: RefObject<SVGSVGElement | null>;
  /** The colours it is drawn in when that is the dark theme's set, which paper cannot carry. */
  darkColours: CanvasColours | null;
  filteredZones: FiveSZone[];
  rolloutQueue: Parameters<typeof rolloutQueueCsvRows>[0];
  redTagRegister: Parameters<typeof redTagRegisterCsvRows>[0];
  auditWalkItems: Parameters<typeof auditWalkCsvRows>[0];
  showAuditControls: boolean;
  actionText: (action: ZoneAction) => string;
  nextActionText: (actions: ZoneAction[]) => string;
  /** Tells the reader what came of it. */
  say: (message: string) => void;
  t: TFunction;
}

export const planFiles = ({
  plan,
  canvas,
  darkColours,
  filteredZones,
  rolloutQueue,
  redTagRegister,
  auditWalkItems,
  showAuditControls,
  actionText,
  nextActionText,
  say,
  t,
}: PlanFileSources) => {
  /*
    The registers exported from here are read by whoever exported them - a
    supervisor's spreadsheet, a board on the wall - so they are worded by
    floorPlanRegisters in that person's words; this only picks the zones and
    names the file.
  */
  const downloadZoneLabels = () => {
    if (!plan) return;
    const labels = fiveSLayoutService.buildZoneLabelRows(plan);
    downloadCsv(`5s-zone-labels-${fileStem(plan.name)}.csv`, zoneLabelCsvRows(plan, labels, showAuditControls, t));
    say(t('fiveS.ui.msgLabelsCsv'));
  };

  const downloadAreaRegisterCsv = () => {
    if (!plan) return;
    downloadCsv(
      `${fileStem(plan.name)}-area-register.csv`,
      areaRegisterCsvRows(filteredZones, showAuditControls, nextActionText, t),
    );
    say(t('fiveS.ui.msgAreaRegisterExported', { count: filteredZones.length }));
  };

  const downloadRolloutQueueCsv = () => {
    if (!plan) return;
    downloadCsv(`${fileStem(plan.name)}-rollout-queue.csv`, rolloutQueueCsvRows(rolloutQueue, showAuditControls, actionText, t));
    say(t('fiveS.ui.msgRolloutExported', { count: rolloutQueue.length }));
  };

  const downloadRedTagRegisterCsv = () => {
    if (!plan) return;
    downloadCsv(`${fileStem(plan.name)}-red-tag-register.csv`, redTagRegisterCsvRows(redTagRegister, t));
    say(t('fiveS.ui.msgRedTagExported', { count: redTagRegister.length }));
  };

  const downloadAuditWalkCsv = () => {
    if (!plan) return;
    downloadCsv(`${fileStem(plan.name)}-audit-walk.csv`, auditWalkCsvRows(auditWalkItems, t));
    say(t('fiveS.ui.msgAuditWalkExported', { count: auditWalkItems.length }));
  };

  const downloadPlanJson = () => {
    if (!plan) return;

    saveFile(JSON.stringify(plan, null, 2), 'application/json;charset=utf-8', `${fileStem(plan.name)}-backup.json`);
    say(t('fiveS.ui.msgBackupExported'));
  };

  const downloadFloorPlanSvg = () => {
    if (!plan || !canvas.current) return;

    const svg = canvas.current.cloneNode(true) as SVGSVGElement;
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    svg.setAttribute('width', String(CANVAS_WIDTH));
    svg.setAttribute('height', String(CANVAS_HEIGHT));
    svg.querySelectorAll('[data-testid]').forEach((element) => element.removeAttribute('data-testid'));

    /*
      A plan leaving the editor is going onto white paper, whatever theme it
      was drawn in. Exporting the night colours would hand somebody a file
      that prints as a black rectangle — and the dark set exists for looking
      at a screen, not for the wall of a plant.
    */
    if (darkColours) repaintForPaper(svg, darkColours, canvasColours(false));

    const source = new XMLSerializer().serializeToString(svg);
    saveFile(source, 'image/svg+xml;charset=utf-8', `${fileStem(plan.name)}-floorplan.svg`);
    say(t('fiveS.ui.msgSvgExported'));
  };

  // The sheet itself is built in floorPlanRegisters (zoneLabelSheet); this only opens and prints it.
  const printZoneLabels = () => {
    if (!plan) return;

    const printWindow = window.open('', '_blank', 'width=900,height=700');

    if (!printWindow) {
      say(t('fiveS.ui.msgPrintFailed'));
      return;
    }

    printWindow.document.write(zoneLabelSheet(plan, window.location.origin, showAuditControls, t));
    printWindow.document.close();
    printWindow.focus();
    printWindow.print();
    say(t('fiveS.ui.msgLabelsPrint'));
  };

  return {
    downloadZoneLabels,
    downloadAreaRegisterCsv,
    downloadRolloutQueueCsv,
    downloadRedTagRegisterCsv,
    downloadAuditWalkCsv,
    downloadPlanJson,
    downloadFloorPlanSvg,
    printZoneLabels,
  };
};
