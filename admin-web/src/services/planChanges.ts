/**
 * What one save of a 5S plan changed, against the copy it was made from.
 *
 * The plan is saved whole, and most of it is as it was read. The server cannot tell a field somebody changed from one
 * they only carried along, so of two people filling in different areas of one table, the second save undid the first.
 * This names the differences and the server writes only those (backend, layout-merge.ts).
 */
import type { FiveSLayoutPlan, FiveSRedTag, FiveSZone } from '../types/fiveS.types';

/** The parts of a plan besides its areas, each saved as a whole. The same list as the server's PLAN_PARTS. */
const PARTS = [
  'name', 'site', 'floor', 'scale', 'backgroundImage', 'backgroundOpacity', 'showGrid', 'snapToGrid', 'showDimensions',
  'objects', 'corners', 'walls', 'openings', 'roomLabels', 'metresPerUnit', 'auditTiers', 'routes',
] as const satisfies readonly (keyof FiveSLayoutPlan)[];

export interface PlanChanges {
  /** Areas added or edited, each with the names of the fields that differ. */
  zones: { id: string; fields: string[] }[];
  removedZones: string[];
  redTags: string[];
  removedRedTags: string[];
  parts: string[];
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

const byId = <T extends { id: string }>(items: T[]) => new Map(items.map((item) => [item.id, item]));

const differentFields = (before: FiveSZone | undefined, after: FiveSZone) =>
  [...new Set([...Object.keys(before ?? {}), ...Object.keys(after)])].filter(
    (field) => field !== 'id' && !same(before?.[field as keyof FiveSZone], after[field as keyof FiveSZone]),
  );

const union = <T>(a: T[], b: T[]) => [...new Set([...a, ...b])];

/** Two answers to "what changed" as one: everything either of them names. */
export const bothChanges = (a: PlanChanges, b: PlanChanges): PlanChanges => {
  const fields = new Map(a.zones.map((zone) => [zone.id, zone.fields]));
  for (const zone of b.zones) fields.set(zone.id, union(fields.get(zone.id) ?? [], zone.fields));

  return {
    zones: [...fields].map(([id, names]) => ({ id, fields: names })),
    removedZones: union(a.removedZones, b.removedZones),
    redTags: union(a.redTags, b.redTags),
    removedRedTags: union(a.removedRedTags, b.removedRedTags),
    parts: union(a.parts, b.parts),
  };
};

export const planChanges = (before: FiveSLayoutPlan, after: FiveSLayoutPlan): PlanChanges => {
  const zonesBefore = byId(before.zones);
  const zonesAfter = byId(after.zones);
  const changes: PlanChanges = {
    zones: [],
    removedZones: before.zones.filter((zone) => !zonesAfter.has(zone.id)).map((zone) => zone.id),
    redTags: [],
    removedRedTags: [],
    parts: PARTS.filter((part) => !same(before[part], after[part])),
  };

  for (const zone of after.zones) {
    const was = zonesBefore.get(zone.id);
    const fields = differentFields(was, zone);
    if (was && !fields.length) continue;
    changes.zones.push({ id: zone.id, fields });

    // Tags area by area: one that moved to another area is raised there and removed here.
    const tagsBefore = byId<FiveSRedTag>(was?.redTags ?? []);
    const tagsAfter = byId<FiveSRedTag>(zone.redTags ?? []);
    changes.redTags.push(...[...tagsAfter.values()].filter((tag) => !same(tagsBefore.get(tag.id), tag)).map((tag) => tag.id));
    changes.removedRedTags.push(...[...tagsBefore.keys()].filter((id) => !tagsAfter.has(id)));
  }

  return changes;
};
