/**
 * The 5S editor's registers as CSV rows: the zone labels, the area register,
 * the rollout queue, the red-tag register and the audit walk.
 *
 * Split out of FiveSFloorPlanSetup, which gathers the zones (filtered, queued,
 * sorted) and saves the file through utils/csvFile; these only turn them into
 * rows, so floorPlanRegisters.test.ts can pin what each file holds.
 *
 * Every register is in the reader's words - a supervisor's spreadsheet, a board
 * on the wall - and every moment is given as the reader's calendar day: the
 * server stamps them in UTC, which is still yesterday in Ulaanbaatar until 08:00.
 */
import type { TFunction } from 'i18next';
import { FiveSLayoutPlan, FiveSRedTag, FiveSZone } from '../../types/fiveS.types';
import { dayOfStamp } from '../../utils/localDay';
import { CsvCell } from '../../utils/csvFile';
import { getAuditDueDate } from './auditSchedule';
import { AuditWalkStatus } from './floorPlanFormats';
import { ZoneAction, getRedTagCount, getZoneActionItems, redTagStatusKey, stageKeys } from './floorPlanRules';
import { buildZoneLabelRows } from '../../services/zoneLabelsCsv';
import { zoneLabelSheetHtml } from './floorPlanExport';
import { qrPath, zoneUrl } from './zoneLink';

/** A plain day as it is; a moment (an ISO timestamp) as the reader's calendar day. */
export const dayOf = dayOfStamp;

const percent = (score: number | undefined) => (score === undefined ? '' : `${score}%`);

/** The words every register - and the printed label sheet - shares: headings, the owner (or nobody), the stage by name. */
export const wordsFor = (t: TFunction) => ({
  header: (key: string) => t(`fiveS.csv.${key}`),
  owner: (zone: FiveSZone) => zone.ownerName || t('fiveS.ui.unassigned'),
  stage: (zone: FiveSZone) => t(`fiveS.stage.${stageKeys[zone.stage]}`),
  frequency: (zone: FiveSZone) => t(`auditTiers.frequency.${zone.auditFrequency}`),
});

/** Label rows as fiveSLayoutService.buildZoneLabelRows gives them. */
interface ZoneLabelRow {
  id: string;
  code: string;
  zone: string;
  lastAuditScore: string;
  lastAuditAt: string;
  redTags: number;
  lastCleaned: string;
  contents?: string;
  standard?: string;
  labelNote?: string;
}

export const zoneLabelCsvRows = (plan: FiveSLayoutPlan, labels: ZoneLabelRow[], showAudit: boolean, t: TFunction): CsvCell[][] => {
  const words = wordsFor(t);
  const zones = new Map(plan.zones.map((zone) => [zone.id, zone]));
  const headers = (
    showAudit
      ? ['code', 'area', 'owner', 'stage', 'frequency', 'score', 'lastAudit', 'redTags', 'lastCleaned', 'contents', 'standard', 'labelNote']
      : ['code', 'area', 'owner', 'stage', 'redTags', 'lastCleaned', 'contents', 'standard', 'labelNote']
  ).map(words.header);
  const rows = labels.map((label) => {
    const zone = zones.get(label.id)!;
    const audit = showAudit ? [words.frequency(zone), label.lastAuditScore, dayOf(label.lastAuditAt)] : [];
    return [label.code, label.zone, words.owner(zone), words.stage(zone), ...audit, label.redTags, label.lastCleaned, label.contents, label.standard, label.labelNote];
  });
  return [headers, ...rows];
};

/** One row per area, with its next action worded by the editor (`nextAction`). */
export const areaRegisterCsvRows = (
  zones: FiveSZone[],
  showAudit: boolean,
  nextAction: (actions: ZoneAction[]) => string,
  t: TFunction,
): CsvCell[][] => {
  const words = wordsFor(t);
  const headers = (
    showAudit
      ? ['code', 'area', 'owner', 'stage', 'score', 'lastAudit', 'auditDue', 'redTags', 'lastCleaned', 'nextAction']
      : ['code', 'area', 'owner', 'stage', 'redTags', 'lastCleaned', 'nextAction']
  ).map(words.header);
  const rows = zones.map((zone) => {
    const next = nextAction(getZoneActionItems(zone, showAudit));
    const audit = showAudit ? [percent(zone.lastAuditScore), dayOf(zone.lastAuditAt), getAuditDueDate(zone) || t('fiveS.task.now')] : [];
    return [zone.code, zone.name, words.owner(zone), words.stage(zone), ...audit, getRedTagCount(zone), zone.lastCleanedAt || '', next];
  });
  return [headers, ...rows];
};

/** An area in the rollout queue, as the editor ranks it. */
interface QueuedZone {
  zone: FiveSZone;
  priority: string;
  dueDate: string;
  nextAction: string;
}

export const rolloutQueueCsvRows = (
  queue: QueuedZone[],
  showAudit: boolean,
  actionText: (action: ZoneAction) => string,
  t: TFunction,
): CsvCell[][] => {
  const words = wordsFor(t);
  const headers = ['code', 'area', 'owner', 'stage', 'priority', 'dueDate', 'nextAction', 'openActions'].map(words.header);
  const rows = queue.map((item) => [
    item.zone.code,
    item.zone.name,
    words.owner(item.zone),
    words.stage(item.zone),
    t(`actions.priority.${item.priority}`),
    item.dueDate,
    item.nextAction,
    getZoneActionItems(item.zone, showAudit).map(actionText).join('; '),
  ]);
  return [headers, ...rows];
};

export const redTagRegisterCsvRows = (register: Array<{ zone: FiveSZone; redTag: FiveSRedTag }>, t: TFunction): CsvCell[][] => {
  const words = wordsFor(t);
  const headers = ['code', 'area', 'owner', 'item', 'status', 'dueDate', 'created', 'closed', 'disposition'].map(words.header);
  const rows = register.map(({ zone, redTag }) => [
    zone.code,
    zone.name,
    redTag.ownerName || words.owner(zone),
    redTag.title,
    t(`fiveS.redTagStatus.${redTagStatusKey(redTag.status)}`),
    redTag.dueDate || '',
    dayOf(redTag.createdAt),
    dayOf(redTag.closedAt),
    redTag.disposition,
  ]);
  return [headers, ...rows];
};

/** An area on the audit walk, in walking order, with when it is due. */
interface WalkStop {
  zone: FiveSZone;
  timing: { status: AuditWalkStatus; dueDate: string; daysUntil: number };
}

export const auditWalkCsvRows = (walk: WalkStop[], t: TFunction): CsvCell[][] => {
  const words = wordsFor(t);
  const headers = ['route', 'code', 'area', 'owner', 'frequency', 'lastAudit', 'nextAudit', 'status', 'score', 'redTags'].map(words.header);
  const rows = walk.map((item, index) => [
    index + 1,
    item.zone.code,
    item.zone.name,
    words.owner(item.zone),
    words.frequency(item.zone),
    dayOf(item.zone.lastAuditAt),
    item.timing.dueDate,
    t(`fiveS.walk.${item.timing.status}`, { days: Math.abs(item.timing.daysUntil) }),
    percent(item.zone.lastAuditScore),
    getRedTagCount(item.zone),
  ]);
  return [headers, ...rows];
};

/**
 * The printable label sheet for every area on a plan, as one HTML page.
 *
 * Each label carries a square pointing at that area's page. It is drawn as an
 * SVG path in module units and scaled by the sheet, so it stays crisp however
 * large the label is printed - a raster at screen resolution does not.
 *
 * The address comes from the browser the sheet is printed from (`origin`),
 * which is the address the people who will scan it can reach: a label printed
 * from a laptop on the plant network that points at `localhost` works for
 * exactly one person. The words are the reader's: the stage by name, not its
 * number, and nobody's area as the page says it.
 */
export const zoneLabelSheet = (plan: FiveSLayoutPlan, origin: string, showAuditControls: boolean, t: TFunction) => {
  const codes = new Map(plan.zones.map((zone) => [zone.id, qrPath(zoneUrl(origin, plan.id, zone.id))]));
  const zones = new Map(plan.zones.map((zone) => [zone.id, zone]));
  const words = wordsFor(t);
  const label = (key: string) => t(`fiveS.ui.label${key}`);

  return zoneLabelSheetHtml({
    title: plan.name,
    labels: buildZoneLabelRows(plan).map((row) => {
      const zone = zones.get(row.id)!;
      return { ...row, owner: words.owner(zone), stage: words.stage(zone) };
    }),
    codes,
    showAuditControls,
    words: {
      owner: label('Owner'),
      stage: label('Stage'),
      cycle: label('Cycle'),
      lastScore: label('LastScore'),
      lastAudit: label('LastAudit'),
      redTags: label('RedTags'),
      cleaned: label('Cleaned'),
      contents: label('Contents'),
      standard: label('Standard'),
      label: label('Label'),
    },
  });
};
