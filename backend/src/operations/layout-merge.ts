/**
 * Keeping what the floor wrote while the plan was open in the editor.
 *
 * The editor saves a whole plan: every zone, with everything in it. But some
 * of a zone is written from the floor, through routes of its own - a red tag
 * raised from a phone, "cleaned today", an audit's score, a tag closed when
 * its cleanup task was finished. Saved as it stood when the editor opened
 * it, the plan wrote all of that back to what it was: the phone's tag
 * vanished, the area read as uncleaned, the score went back a week.
 *
 * So those facts are merged rather than replaced. Dates keep the later of the
 * two; a closed tag stays closed; and a tag the editor has never seen - one
 * raised after `base`, when the editor read the plan - is kept. A tag the
 * editor did see and no longer sends was removed there, and stays removed.
 *
 * Two people can also have the plan open at once, each changing their own
 * areas. A client that says what it changed (`PlanChanges`) has only that
 * written; everything it merely carried along stays as it is stored.
 */
type Zone = Record<string, any>;
type RedTag = Record<string, any>;

/** The parts of a plan besides its areas, each saved as a whole. */
export const PLAN_PARTS = [
  'name', 'site', 'floor', 'scale', 'backgroundImage', 'backgroundOpacity', 'showGrid', 'snapToGrid', 'showDimensions',
  'objects', 'corners', 'walls', 'openings', 'roomLabels', 'metresPerUnit', 'auditTiers', 'routes',
] as const;

/** What one save changed, against the copy of the plan it was made from. */
export interface PlanChanges {
  /** Areas added or edited, each with the names of the fields that differ. */
  zones: { id: string; fields: string[] }[];
  removedZones: string[];
  /** Red tags raised, edited or closed in the editor. */
  redTags: string[];
  removedRedTags: string[];
  /** Of the rest of the drawing, what differs. */
  parts: string[];
}

const later = (a?: string, b?: string) => {
  if (!a) return b;
  if (!b) return a;
  return new Date(b).getTime() > new Date(a).getTime() ? b : a;
};

const isOpen = (redTag: RedTag) => !redTag.closedAt && ['open', 'review'].includes(String(redTag.status));

const mergeRedTags = (stored: RedTag[], sent: RedTag[], base?: Date): RedTag[] => {
  const storedById = new Map(stored.map((redTag) => [redTag.id, redTag]));
  const sentIds = new Set(sent.map((redTag) => redTag.id));

  const kept = sent.map((redTag) => {
    const before = storedById.get(redTag.id);
    // Closed on the floor while the editor still showed it open.
    return before?.closedAt && !redTag.closedAt ? { ...redTag, closedAt: before.closedAt } : redTag;
  });

  const raisedSince = base
    ? stored.filter(
        (redTag) =>
          !sentIds.has(redTag.id) && redTag.createdAt && new Date(redTag.createdAt).getTime() > base.getTime(),
      )
    : [];

  return [...kept, ...raisedSince];
};

/**
 * A tag the web client made up for an area stored with only a count of them (`normalizeZoneRedTags`). It is stored
 * nowhere, so it is kept as sent the first time the area's tags are written.
 */
const isFromCount = (redTag: RedTag) => String(redTag.id).startsWith('legacy-redtag-');

/** The same, when the client says which tags it touched: no clock to compare, and a tag it only carried is left alone. */
const mergeChangedRedTags = (stored: RedTag[], sent: RedTag[], changes: PlanChanges): RedTag[] => {
  const storedById = new Map(stored.map((redTag) => [redTag.id, redTag]));
  const sentIds = new Set(sent.map((redTag) => redTag.id));
  const touched = new Set(changes.redTags);
  const removed = new Set(changes.removedRedTags);

  const kept = sent.flatMap((redTag) => {
    const before = storedById.get(redTag.id);
    if (!touched.has(redTag.id)) return before ? [before] : !stored.length && isFromCount(redTag) ? [redTag] : [];
    return [before?.closedAt && !redTag.closedAt ? { ...redTag, closedAt: before.closedAt } : redTag];
  });

  return [...kept, ...stored.filter((redTag) => !sentIds.has(redTag.id) && !removed.has(redTag.id))];
};

const mergeTierAudits = (stored?: Record<string, any>, sent?: Record<string, any>) => {
  if (!stored) return sent;
  const merged: Record<string, any> = { ...(sent ?? {}) };

  for (const [tier, audit] of Object.entries(stored)) {
    const mine = merged[tier];
    merged[tier] = !mine || later(mine.lastAuditAt, audit?.lastAuditAt) !== mine.lastAuditAt ? audit : mine;
  }

  return merged;
};

/** One area as sent, with what the floor wrote to it since kept. */
const keepFloorFacts = (before: Zone, zone: Zone, mergeTags: (stored: RedTag[], sent: RedTag[]) => RedTag[]): Zone => {
  const merged: Zone = { ...zone };

  merged.lastCleanedAt = later(zone.lastCleanedAt, before.lastCleanedAt);

  // A score and its date go together: the later audit's pair.
  if (later(zone.lastAuditAt, before.lastAuditAt) !== zone.lastAuditAt) {
    merged.lastAuditAt = before.lastAuditAt;
    merged.lastAuditScore = before.lastAuditScore;
  }

  // The first score an area ever had is the server's to keep.
  if (before.baselineAt) {
    merged.baselineScore = before.baselineScore;
    merged.baselineAt = before.baselineAt;
  }

  const tierAudits = mergeTierAudits(before.tierAudits, zone.tierAudits);
  if (tierAudits) merged.tierAudits = tierAudits;

  // An area whose tags were not touched and never listed keeps its bare count.
  const onlyCounted = !before.redTags?.length && zone.redTags === before.redTags;

  if (!onlyCounted && (Array.isArray(before.redTags) || Array.isArray(zone.redTags))) {
    merged.redTags = mergeTags(before.redTags ?? [], zone.redTags ?? []);
    merged.redTagCount = merged.redTags.filter(isOpen).length;
  }

  return merged;
};

/** A whole plan from a client that does not say what it changed. */
export const mergeFloorFacts = (stored: Zone[], sent: Zone[], base?: Date): Zone[] => {
  const storedById = new Map((stored ?? []).map((zone) => [zone.id, zone]));

  return (sent ?? []).map((zone) => {
    const before = storedById.get(zone.id);
    return before ? keepFloorFacts(before, zone, (tags, sentTags) => mergeRedTags(tags, sentTags, base)) : zone;
  });
};

/**
 * The areas after a save that says what it changed.
 *
 * An area it did not touch is the stored one, or gone if somebody removed it. One it did touch takes only the fields
 * it changed, so two people's changes to one area both stand; if somebody removed it meanwhile it comes back, because
 * what was typed into it is worth more than the removal. An area it never saw - added by somebody else - stays.
 */
export const mergeZoneChanges = (stored: Zone[], sent: Zone[], changes: PlanChanges): Zone[] => {
  const storedById = new Map((stored ?? []).map((zone) => [zone.id, zone]));
  const sentIds = new Set((sent ?? []).map((zone) => zone.id));
  const fieldsOf = new Map(changes.zones.map(({ id, fields }) => [id, fields]));
  const removed = new Set(changes.removedZones);

  const kept = (sent ?? []).flatMap((zone) => {
    const before = storedById.get(zone.id);
    const fields = fieldsOf.get(zone.id);
    if (!fields) return before ? [before] : [];
    if (!before) return [zone];

    const known = new Set([...Object.keys(before), ...Object.keys(zone)]);
    const changed = fields.filter((field) => field !== 'id' && known.has(field)).map((field) => [field, zone[field]]);
    return [
      keepFloorFacts(before, { ...before, ...Object.fromEntries(changed) }, (tags, sentTags) =>
        mergeChangedRedTags(tags, sentTags, changes),
      ),
    ];
  });

  return [...kept, ...(stored ?? []).filter((zone) => !sentIds.has(zone.id) && !removed.has(zone.id))];
};
