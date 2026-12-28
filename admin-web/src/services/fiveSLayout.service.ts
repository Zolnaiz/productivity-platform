/**
 * API client for the floor plan, zones, red tags and plan versions; in the demo workspace keeps the plan in
 * demoPlanStore.
 */
import { withRooms } from '../components/fives/floorPlanRoomSummary';
import { FiveSLayoutPlan, FiveSRedTag, FiveSZone, FloorPlanObject, FloorPlanObjectType } from '../types/fiveS.types';
import { withSyncedRedTags } from '../components/fives/floorPlanRules';
import { pruneOpenings } from '../components/fives/floorPlanOpenings';
import { del, get, getAccessToken, isDemoMode, patch, post, shouldUseDemoFallback } from './api';
import { readDemoPlans, replaceDemoPlan, writeDemoPlans } from './demoPlanStore';
import { FiveSLayoutVersion } from '../types/fiveS.types';
import { defaultPlan, defaultPlans } from './fiveSLayoutDemoSeed';
import { bothChanges, planChanges } from './planChanges';
import { buildZoneLabelRows } from './zoneLabelsCsv';

type ApiEnvelope<T> = T | { data: T; success?: boolean };

const now = () => new Date().toISOString();


const unwrap = <T>(response: ApiEnvelope<T>): T => {
  if (response && typeof response === 'object' && 'data' in response) {
    return response.data as T;
  }

  return response as T;
};

const hasRealAccessToken = () => Boolean(getAccessToken()) && !isDemoMode();

const resolveDemoData = <T>(demoData: T | (() => T)): T =>
  typeof demoData === 'function' ? (demoData as () => T)() : demoData;

const fallback = async <T>(request: () => Promise<ApiEnvelope<T>>, demoData: T | (() => T)): Promise<T> => {
  if (!hasRealAccessToken()) {
    return resolveDemoData(demoData);
  }

  try {
    return unwrap(await request());
  } catch (error) {
    if (!shouldUseDemoFallback(error)) {
      // The server's own answer (403, 400, 404…), so the page can say what it
      // said; a new Error here made every refusal read as "offline".
      throw error;
    }
    return resolveDemoData(demoData);
  }
};

/**
 * What the server is told.
 *
 * The wall graph and the scale were missing from this list while the editor
 * was learning to draw walls, find rooms and measure in metres — so a plan
 * drawn against a real backend was complete on screen and empty again after a
 * reload, silently, because the fields were dropped on the way out rather than
 * refused.
 */
const withoutServerFields = (plan: FiveSLayoutPlan) => {
  const payload = {
    name: plan.name,
    site: plan.site,
    floor: plan.floor ?? '',
    scale: plan.scale,
    backgroundImage: plan.backgroundImage || '',
    backgroundOpacity: plan.backgroundOpacity ?? 0.55,
    showGrid: plan.showGrid ?? true,
    snapToGrid: plan.snapToGrid ?? true,
    showDimensions: plan.showDimensions ?? false,
    /*
      The audit layers and the spaghetti diagrams. Both are edited on the plan
      and neither was ever sent, so against a real server a layer renamed or a
      route drawn was gone on the next reload. Left out when the plan has none
      loaded, so an older copy cannot clear what is stored.
    */
    ...(plan.auditTiers ? { auditTiers: plan.auditTiers } : {}),
    ...(plan.routes ? { routes: plan.routes } : {}),
    zones: plan.zones,
    objects: plan.objects,
    corners: plan.corners ?? [],
    walls: plan.walls ?? [],
    openings: plan.openings ?? [],
    roomLabels: plan.roomLabels ?? [],
    ...(plan.metresPerUnit ? { metresPerUnit: plan.metresPerUnit } : {}),
    // When this copy of the plan was read, so what the floor wrote since - a
    // red tag raised from a phone - is kept rather than saved over.
    ...(plan.readAt && !Number.isNaN(Date.parse(plan.readAt)) ? { baseUpdatedAt: plan.readAt } : {}),
  };

  return payload;
};

const isOpenRedTag = (status: string | undefined) => status === 'open' || status === 'review';

const normalizeZoneRedTags = (zone: FiveSZone) => {
  if (zone.redTags?.length) {
    return zone.redTags;
  }

  return Array.from({ length: zone.redTagCount ?? 0 }, (_, index) => ({
    id: `legacy-redtag-${zone.id}-${index + 1}`,
    title: `Red-tag item ${index + 1}`,
    disposition: 'Document disposition',
    status: 'open' as const,
    ownerId: zone.ownerId,
    ownerName: zone.ownerName,
    dueDate: '',
    createdAt: '',
  }));
};

const normalizePlan = (plan: FiveSLayoutPlan): FiveSLayoutPlan => ({
  ...plan,
  readAt: plan.readAt ?? plan.updatedAt,
  backgroundImage: plan.backgroundImage || '',
  backgroundOpacity: plan.backgroundOpacity ?? 0.55,
  showGrid: plan.showGrid ?? true,
  snapToGrid: plan.snapToGrid ?? true,
  showDimensions: plan.showDimensions ?? false,
  zones: (plan.zones || []).map((zone) => {
    const redTags = normalizeZoneRedTags(zone);

    return {
      ...zone,
      lastAuditAt: zone.lastAuditAt || '',
      redTagCount: redTags.length ? redTags.filter((redTag) => isOpenRedTag(redTag.status)).length : zone.redTagCount ?? 0,
      redTags,
      lastCleanedAt: zone.lastCleanedAt || '',
    };
  }),
  objects: plan.objects || [],
  corners: plan.corners || [],
  walls: plan.walls || [],
  // Openings whose wall has gone are dropped on the way in: a door that
  // outlives its wall draws nowhere and can never be reached to delete.
  openings: pruneOpenings(plan.openings || [], plan.walls || []),
  roomLabels: plan.roomLabels || [],
});

/**
 * An organization's own plan, left empty when it is empty.
 *
 * This used to substitute a pre-drawn sample office whenever the plan had no
 * zones — so somebody signing up for the first time was shown a building that
 * was not theirs, with areas named Reception and Workstations, and their first
 * job was working out that none of it was real and deleting it. An empty plan
 * is not a problem to paper over; it is what a new workspace is, and the
 * editor now offers a blueprint import, a blank plan or a named template
 * instead of pretending the question is already answered.
 *
 * Demo mode still has its sample plan. That is what demo mode is for, and it
 * says so on the sign-in screen.
 */
const withOwnLayout = (plan: FiveSLayoutPlan): FiveSLayoutPlan =>
  normalizePlan({
    ...plan,
    zones: plan.zones || [],
    objects: plan.objects || [],
    updatedAt: plan.updatedAt || now(),
  });

/*
  What the server has of each copy of a plan open here: as it was read, then as it was last saved. A save is compared
  with it, so the server hears what this person changed rather than everything they had on screen, and an area somebody
  else renamed meanwhile keeps its new name. By plan and by when it was read, which every edited copy carries along.
*/
const KEPT_COPIES = 40;
const serverCopies = new Map<string, FiveSLayoutPlan>();
const copyKey = (plan: FiveSLayoutPlan) => `${plan.id}@${plan.readAt ?? ''}`;

const rememberCopy = (plan: FiveSLayoutPlan) => {
  serverCopies.delete(copyKey(plan));
  serverCopies.set(copyKey(plan), plan);
  if (serverCopies.size > KEPT_COPIES) serverCopies.delete(serverCopies.keys().next().value as string);
  return plan;
};

const fromServer = (plan: FiveSLayoutPlan) => rememberCopy(withOwnLayout(plan));

/**
 * Saves of one plan, one after another.
 *
 * The editor saves again without waiting for the last answer. Worked out against the copy from before that save, an
 * undo looked like no change at all, and the server kept what had been undone.
 */
const savesUnderWay = new Map<string, Promise<unknown>>();

const inTurn = <T>(key: string, save: () => Promise<T>): Promise<T> => {
  const before = savesUnderWay.get(key);
  const mine = before ? before.then(save, save) : save();
  savesUnderWay.set(key, mine);
  const done = () => {
    if (savesUnderWay.get(key) === mine) savesUnderWay.delete(key);
  };
  mine.then(done, done);
  return mine;
};

/** Saves that got no answer. The server may hold them, so the next save also names what differs from them. */
const unansweredSaves = new Map<string, FiveSLayoutPlan[]>();

const gotNoAnswer = (error: unknown) => {
  const status = (error as { response?: { status?: number } } | undefined)?.response?.status;
  return status === undefined || status >= 500;
};

/** Sends one plan to the server, naming what it changed; see planChanges.ts. */
const sendPlan = async (plan: FiveSLayoutPlan) => {
  const key = copyKey(plan);
  // An imported plan was not read here: it is sent without `changes`, and taken whole.
  const copy = serverCopies.get(key);
  const unanswered = unansweredSaves.get(key) ?? [];
  const changes =
    copy && unanswered.reduce((all, sent) => bothChanges(all, planChanges(sent, plan)), planChanges(copy, plan));
  const body = { ...withoutServerFields(plan), ...(changes ? { changes } : {}) };

  // By id when the plan has one, so a building with several floors saves
  // the floor being edited rather than whichever comes back first.
  const path = plan.id && !plan.id.startsWith('default-') ? `/five-s-layouts/${plan.id}` : '/five-s-layout';

  try {
    const saved = await patch<FiveSLayoutPlan>(path, body);
    unansweredSaves.delete(key);
    // The editor goes on from its own copy, the area table from the answer.
    if (copy) rememberCopy(plan);
    return rememberCopy(normalizePlan(unwrap(saved)));
  } catch (error) {
    if (copy && gotNoAnswer(error)) unansweredSaves.set(key, [...unanswered, plan]);
    throw error;
  }
};

/** Every plan the demo holds, seeded the first time anybody looks. */
const readPlans = (): FiveSLayoutPlan[] => {
  const stored = readDemoPlans<FiveSLayoutPlan & Record<string, unknown>>();

  if (stored?.length) {
    return stored.map(normalizePlan);
  }

  return writeDemoPlans(defaultPlans()).map(normalizePlan);
};

/**
 * One plan by id, or the first when nothing is asked for.
 *
 * A label printed for an area names the plan it is on, so opening it has to
 * find that plan rather than whichever is stored first — the same rule the
 * server follows.
 */
const readPlan = (id?: string) => {
  const plans = readPlans();

  return (id && plans.find((plan) => plan.id === id)) || plans[0];
};

const savePlan = (plan: FiveSLayoutPlan) => {
  const nextPlan = { ...plan, updatedAt: now() };
  const plans = readPlans();
  const known = plans.some((candidate) => candidate.id === nextPlan.id);

  writeDemoPlans(known ? replaceDemoPlan(plans, nextPlan) : [...plans, nextPlan]);

  return normalizePlan(nextPlan);
};

const nextZoneCode = (zones: FiveSZone[]) => {
  const maxNumber = zones.reduce((max, zone) => {
    const value = Number(zone.code.replace(/^\D+/, ''));
    return Number.isFinite(value) ? Math.max(max, value) : max;
  }, 0);
  return `A${String(maxNumber + 1).padStart(2, '0')}`;
};

const colorOptions = ['#38bdf8', '#22c55e', '#f59e0b', '#a855f7', '#ef4444', '#14b8a6', '#64748b'];

const createZone = (zones: FiveSZone[]): FiveSZone => {
  const index = zones.length;
  return {
    id: `zone-${Date.now()}`,
    code: nextZoneCode(zones),
    name: 'New 5S area',
    color: colorOptions[index % colorOptions.length],
    x: 80 + (index % 4) * 36,
    y: 70 + (index % 3) * 32,
    width: 190,
    height: 118,
    contents: '',
    standard: '',
    labelText: '',
    stage: 'sort',
    auditFrequency: 'weekly',
  };
};

const objectLabels: Record<FloorPlanObjectType, string> = {
  wall: 'Wall',
  door: 'Door',
  desk: 'Desk',
  chair: 'Chair',
  table: 'Meeting table',
  shelf: 'Shelf',
  cabinet: 'Cabinet',
  pallet: 'Pallet',
  racking: 'Racking bay',
  workbench: 'Workbench',
  printer: 'Printer',
  equipment: 'Equipment',
  whiteboard: 'Whiteboard',
  sofa: 'Sofa',
  plant: 'Plant',
  waste_bin: 'Waste bin',
  sink: 'Sink',
};

/** What a legacy type with no real size falls back to. */
const LEGACY_SIZE = { width: 120, height: 40 };

/**
 * A new object, at the size the caller says it is.
 *
 * The size used to live here, in canvas pixels: a desk was 86 by 52 because
 * that looked about right. Nothing could be checked against anything — not
 * whether four of them fit along a wall, not whether a pallet truck could get
 * between two benches. The catalogue now holds real dimensions in metres and
 * the editor converts them through the plan's own scale, which is the only
 * place that knows what the scale is.
 */
const createObject = (
  type: FloorPlanObjectType,
  placement?: { x: number; y: number; width: number; height: number },
): FloorPlanObject => ({
  id: `${type}-${Date.now()}`,
  type,
  label: objectLabels[type] ?? type,
  x: placement?.x ?? 410,
  y: placement?.y ?? 254,
  width: placement?.width ?? LEGACY_SIZE.width,
  height: placement?.height ?? LEGACY_SIZE.height,
});


export const fiveSLayoutService = {
  /**
   * Every plan the organization has: one per floor of each building.
   *
   * Demo mode has the one it keeps in the browser: a demo with two floors
   * would be inventing a building nobody has.
   */
  getPlans: () =>
    fallback<FiveSLayoutPlan[]>(
      async () => (await get<FiveSLayoutPlan[]>('/five-s-layouts')).map(fromServer),
      readPlans,
    ),

  createPlan: (plan: { name: string; site: string; floor?: string }) =>
    fallback<FiveSLayoutPlan>(
      async () => fromServer(await post<FiveSLayoutPlan>('/five-s-layouts', plan)),
      () => {
        // A real second plan rather than a pretend one: the demo holds a list,
        // so a floor somebody adds here is a floor they can then draw on.
        const added = normalizePlan({
          ...defaultPlan,
          id: `demo-plan-${Date.now()}`,
          name: plan.name,
          site: plan.site,
          floor: plan.floor ?? '',
          zones: [],
          objects: [],
          updatedAt: now(),
        });

        writeDemoPlans([...readPlans(), added]);

        return added;
      },
    ),

  deletePlan: (id: string) =>
    fallback<{ id: string; deleted: boolean }>(
      () => del<{ id: string; deleted: boolean }>(`/five-s-layouts/${id}`),
      () => {
        const plans = readPlans();

        // Never the last one: an organization with no plan has nowhere to put
        // an area, and the editor would have nothing to open.
        if (plans.length <= 1 || !plans.some((plan) => plan.id === id)) {
          return { id, deleted: false };
        }

        writeDemoPlans(plans.filter((plan) => plan.id !== id));

        return { id, deleted: true };
      },
    ),

  /**
   * Raises a red tag on one zone, from wherever somebody is standing.
   *
   * Its own route rather than a plan save: whoever finds the clutter may say
   * so without being able to redraw the building, and the server decides the
   * id, the status and the date.
   */
  addRedTag: (planId: string, zoneId: string, tag: { title: string; disposition?: string }) =>
    fallback<FiveSRedTag>(
      () => post<FiveSRedTag>(`/five-s-layouts/${planId}/zones/${zoneId}/red-tags`, tag),
      () => {
        const plan = readPlan(planId);
        const raised: FiveSRedTag = {
          id: `redtag-${Date.now()}`,
          title: tag.title.trim(),
          disposition: tag.disposition?.trim() ?? '',
          status: 'open',
          createdAt: now(),
        };

        savePlan({
          ...plan,
          zones: plan.zones.map((zone) =>
            zone.id === zoneId
              ? { ...zone, ...withSyncedRedTags([...(zone.redTags ?? []), raised]) }
              : zone,
          ),
        });

        return raised;
      },
    ),

  /**
   * Records that an area was cleaned, today.
   *
   * The date comes back from the server rather than being decided here: a
   * browser's clock is whatever the machine says it is, and this date is what
   * the audit schedule and the monthly report read.
   */
  markCleaned: (planId: string, zoneId: string) =>
    fallback<{ zoneId: string; lastCleanedAt: string }>(
      () =>
        post<{ zoneId: string; lastCleanedAt: string }>(
          `/five-s-layouts/${planId}/zones/${zoneId}/cleaned`,
          {},
        ),
      () => {
        const plan = readPlan(planId);
        const lastCleanedAt = now().slice(0, 10);

        savePlan({
          ...plan,
          zones: plan.zones.map((zone) => (zone.id === zoneId ? { ...zone, lastCleanedAt } : zone)),
        });

        return { zoneId, lastCleanedAt };
      },
    ),

  /**
   * The days this plan was snapshotted, newest first.
   *
   * Demo mode has none: the snapshots are the server's, and inventing a
   * history for a workspace that has none would be a picture of a feature
   * rather than the feature.
   */
  getPlanVersions: (planId: string) =>
    fallback<FiveSLayoutVersion[]>(
      () => get<FiveSLayoutVersion[]>(`/five-s-layouts/${planId}/versions`),
      () => [],
    ),

  keepPlanVersion: (planId: string, label?: string) =>
    fallback<FiveSLayoutVersion | null>(
      () => post<FiveSLayoutVersion | null>(`/five-s-layouts/${planId}/versions`, { label }),
      () => null,
    ),

  restorePlanVersion: (planId: string, versionId: string) =>
    fallback<FiveSLayoutPlan>(
      async () =>
        fromServer(
          await post<FiveSLayoutPlan>(`/five-s-layouts/${planId}/versions/${versionId}/restore`, {}),
        ),
      () => readPlan(planId),
    ).then(normalizePlan),

  getPlan: (id?: string) =>
    fallback<FiveSLayoutPlan>(
      async () => fromServer(await get<FiveSLayoutPlan>(id ? `/five-s-layout?id=${id}` : '/five-s-layout')),
      () => readPlan(id),
    ),

  /**
   * Saves the plan being edited.
   *
   * Against a real server a failed save is thrown, never quietly kept in this
   * browser instead: the editor has to say so, or somebody draws for an hour
   * into a plan nobody else will ever see. It did exactly that while every
   * save of an audited plan was being refused.
   */
  savePlan: async (unstamped: FiveSLayoutPlan) => {
    // Each zone saved with the room it stands in, for everything that reads per m² (floorPlanRoomSummary.ts).
    const plan = withRooms(unstamped);
    return hasRealAccessToken() ? inTurn(copyKey(plan), () => sendPlan(plan)) : savePlan(plan);
  },

  /**
   * Whether `resetPlan` has anything to go back to: only the demo starts from a sample drawing.
   *
   * A real workspace starts empty. Reset there wrote the sample office over one of its buildings, whichever the
   * server found first, so it is neither offered nor done.
   */
  hasSampleToResetTo: () => !hasRealAccessToken(),

  resetPlan: async () => {
    if (hasRealAccessToken()) throw new Error('A real workspace has no sample plan to reset to.');
    writeDemoPlans(defaultPlans().map((plan) => ({ ...plan, updatedAt: now() })));
    return readPlan();
  },
  createZone,
  createObject,
  buildZoneLabelRows,
};
