/**
 * 5S read per room and per square metre of floor (STATUS P3-26).
 *
 * A zone is a rectangle drawn on the plan; the room it stands in is whatever the walls close in, which only the
 * floor-plan editor works out (admin-web floorPlanWalls.ts detectRooms). The editor writes that room onto each zone
 * when it saves the plan - `zone.room = { key, name, areaSquareMetres }` - since walls change nowhere else. This file
 * adds those zones up, so the server, the monthly report and the phone all read the same numbers:
 *
 *   - open red tags per 100 m² of the room: ten tags in a 2 000 m² warehouse and ten in a 40 m² tool crib are
 *     not the same finding, and a count alone ranks them equal;
 *   - the floor-weighted score: each audited zone's last score weighted by the floor it covers. The plain average
 *     says how the areas are doing (a small crib scoring 40 counts as much as a large hall); the weighted one says
 *     how much of the floor is in order. Both are given, as neither answers the other's question;
 *   - how much of the room's floor is audited at all, so a high score on a sliver of the room is seen as one.
 */

/** A red tag still waiting on somebody: not yet decided, or decided and waiting for review. */
export const OPEN_TAG_STATUSES = ['open', 'review'];

/** What the editor writes onto a zone: the room it stands in (see the file comment). */
export interface ZoneRoom {
  key: string;
  name?: string;
  areaSquareMetres: number;
}

/** The fields of a stored zone this reads; zones are JSON on the layout. */
export interface RoomZone {
  id: string;
  name?: string;
  width?: number;
  height?: number;
  lastAuditScore?: number;
  redTagCount?: number;
  redTags?: Array<{ status?: string }>;
  room?: ZoneRoom;
}

export interface RoomLayout {
  id: string;
  site?: string;
  floor?: string;
  metresPerUnit?: number | null;
  zones?: RoomZone[];
}

export interface RoomRow {
  layoutId: string;
  site: string;
  floor: string;
  key: string;
  name: string;
  areaSquareMetres: number;
  zones: number;
  /** The plain average of the zones' last scores; null when none was audited. */
  averageScore: number | null;
  /** The zones' last scores weighted by the floor each covers; null when none was audited. */
  floorWeightedScore: number | null;
  /** The share of the room's floor inside an audited zone, 0 to 1. */
  auditedShare: number;
  openRedTags: number;
  /** Open red tags per 100 m² of the room; null for a room without a floor area. */
  tagsPerHundred: number | null;
}

export interface RoomsOverview {
  rooms: RoomRow[];
  /** Zones on a plan with walls but in no room (a yard, a corridor, walls not closed), or saved before rooms. */
  unplaced: number;
}

/** The editor's default scale: one grid square of 24 units is a metre (admin-web floorPlanScale.ts, GRID_SIZE). */
const DEFAULT_METRES_PER_UNIT = 1 / 24;

const round1 = (value: number) => Math.round(value * 10) / 10;

/** The floor a zone covers, in square metres, from its drawn size and the plan's scale. */
export const zoneFloor = (zone: RoomZone, metresPerUnit: number | null | undefined) => {
  const scale = metresPerUnit && metresPerUnit > 0 ? metresPerUnit : DEFAULT_METRES_PER_UNIT;
  return Math.abs((zone.width ?? 0) * (zone.height ?? 0)) * scale * scale;
};

/** Open tags on a zone: its list when it has one, otherwise the count an older plan kept. */
export const openTags = (zone: RoomZone) =>
  zone.redTags?.length
    ? zone.redTags.filter((tag) => OPEN_TAG_STATUSES.includes(tag.status ?? 'open')).length
    : Math.max(0, zone.redTagCount ?? 0);

/** Tags per 100 m²; null without a floor to divide by. */
export const perHundred = (count: number, squareMetres: number) =>
  squareMetres > 0 ? round1((count * 100) / squareMetres) : null;

const isRoom = (room: unknown): room is ZoneRoom =>
  !!room &&
  typeof (room as ZoneRoom).key === 'string' &&
  (room as ZoneRoom).key !== '' &&
  typeof (room as ZoneRoom).areaSquareMetres === 'number';

/**
 * Every room with zones in it, across the organisation's plans: worst first - most open tags per 100 m², then the
 * lowest floor-weighted score - which is the order somebody deciding where to walk next reads them in.
 */
export const roomsOf = (layouts: RoomLayout[]): RoomsOverview => {
  const rows: RoomRow[] = [];
  let unplaced = 0;

  for (const layout of layouts) {
    const byRoom = new Map<string, { room: ZoneRoom; zones: RoomZone[] }>();
    for (const zone of layout.zones ?? []) {
      if (!isRoom(zone.room)) {
        unplaced++;
        continue;
      }
      const entry = byRoom.get(zone.room.key) ?? { room: zone.room, zones: [] };
      entry.zones.push(zone);
      byRoom.set(zone.room.key, entry);
    }

    for (const { room, zones } of byRoom.values()) {
      const area = Math.max(0, room.areaSquareMetres);
      const audited = zones.filter((zone) => typeof zone.lastAuditScore === 'number');
      const auditedFloor = audited.reduce((total, zone) => total + zoneFloor(zone, layout.metresPerUnit), 0);
      const weighted = audited.reduce(
        (total, zone) => total + (zone.lastAuditScore as number) * zoneFloor(zone, layout.metresPerUnit),
        0,
      );
      const openRedTags = zones.reduce((total, zone) => total + openTags(zone), 0);

      rows.push({
        layoutId: layout.id,
        site: layout.site ?? '',
        floor: layout.floor ?? '',
        key: room.key,
        name: room.name ?? '',
        areaSquareMetres: round1(area),
        zones: zones.length,
        averageScore: audited.length
          ? round1(audited.reduce((total, zone) => total + (zone.lastAuditScore as number), 0) / audited.length)
          : null,
        floorWeightedScore: auditedFloor > 0 ? round1(weighted / auditedFloor) : null,
        auditedShare: area > 0 ? Math.min(1, Math.round((auditedFloor / area) * 100) / 100) : 0,
        openRedTags,
        tagsPerHundred: perHundred(openRedTags, area),
      });
    }
  }

  rows.sort(
    (a, b) =>
      (b.tagsPerHundred ?? -1) - (a.tagsPerHundred ?? -1) ||
      (a.floorWeightedScore ?? 101) - (b.floorWeightedScore ?? 101) ||
      a.name.localeCompare(b.name),
  );
  return { rooms: rows, unplaced };
};
