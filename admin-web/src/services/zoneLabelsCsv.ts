/**
 * The zone label sheet: one row per area of a plan, for the label printer and
 * the labels' CSV file. The editor (FiveSFloorPlanSetup) puts the owner, stage
 * and headings into the reader's words before either leaves the page.
 *
 * Exposed through `fiveSLayoutService.buildZoneLabelRows`.
 */
import { FiveSLayoutPlan } from '../types/fiveS.types';


export const buildZoneLabelRows = (plan: FiveSLayoutPlan) =>
  plan.zones.map((zone) => ({
    // The id travels with the row so a printed label can carry a code that
    // opens this zone and not another one with the same letter on it.
    id: zone.id,
    code: zone.code,
    zone: zone.name,
    owner: zone.ownerName || 'Unassigned',
    stage: zone.stage,
    auditCycle: zone.auditFrequency,
    lastAuditScore: zone.lastAuditScore === undefined ? '' : `${zone.lastAuditScore}%`,
    lastAuditAt: zone.lastAuditAt || '',
    redTags: zone.redTagCount ?? 0,
    lastCleaned: zone.lastCleanedAt || '',
    contents: zone.contents,
    standard: zone.standard,
    labelNote: zone.labelText,
  }));
