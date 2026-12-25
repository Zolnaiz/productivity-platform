/**
 * The rules of the 5S areas page (pages/FiveSPage.tsx): what one area's card says, in which order the cards stand and
 * what the pills above them count - and what an area is called, for every page that names one. Pure functions over the
 * plans (owner, due day, red tags) and the server's list of how each area has stood (services/fiveSAreas.service.ts);
 * areas.test.ts states the rules.
 */
import type { AreaCheck, AreaStanding } from '../../services/fiveSAreas.service';
import type { FiveSLayoutPlan, FiveSZone } from '../../types/fiveS.types';
import { dayOfStamp } from '../../utils/localDay';
import { AUDIT_PASSING_SCORE } from '../charts/palette';
import { getAuditDueDate, isAuditDue, toCalendarDay } from './auditSchedule';
import { getRedTagCount } from './floorPlanRules';
import { zonePath } from './zoneLink';

/** How many checks a card's line is drawn from; the server sends no more (backend area-standing.ts). */
export const CHECKS_SHOWN = 12;

/** An area and the plan it is drawn on: what a link to its page is made of. */
export interface Area {
  planId: string;
  zone: FiveSZone;
}

export const areasOf = (plans: FiveSLayoutPlan[]): Area[] =>
  plans.flatMap((plan) => plan.zones.map((zone) => ({ planId: plan.id, zone })));

/** «A05 · Багажны өрөө». */
export const areaName = ({ zone }: Area) => [zone.code, zone.name].filter(Boolean).join(' · ');

export const isBelowStandard = (score?: number) => typeof score === 'number' && score < AUDIT_PASSING_SCORE;

/** Areas whose last check fell short, worst first. An area never checked has no score to fall short with. */
export const areasBelow = (areas: Area[]) =>
  areas
    .filter(({ zone }) => isBelowStandard(zone.lastAuditScore))
    .sort((a, b) => (a.zone.lastAuditScore ?? 0) - (b.zone.lastAuditScore ?? 0));

/** One area as its card shows it. */
export interface AreaCardData extends Area {
  /** Oldest first, the last one being how the area stands now; empty where nobody has checked it. */
  checks: AreaCheck[];
  score?: number;
  /** Points against the check before; absent when there is none before, or nothing changed. */
  change?: number;
  below: boolean;
  redTags: number;
  /** The day of the next check; '' for an area never checked, which waits for its first one now. */
  due: string;
  isDue: boolean;
  fixId?: string;
}

/**
 * The area's checks. A score written on the plan before checks named their area has no check of its own, so it is put
 * at the end as one: the big number and the end of the line always say the same.
 */
const checksOf = (zone: FiveSZone, standing?: AreaStanding): AreaCheck[] => {
  const checks = standing?.checks ?? [];
  if (typeof zone.lastAuditScore !== 'number') return checks;
  const last = checks[checks.length - 1];
  const day = zone.lastAuditAt ? toCalendarDay(zone.lastAuditAt) : '';
  return last && dayOfStamp(last.on) >= day ? checks : [...checks, { score: zone.lastAuditScore, on: day }].slice(-CHECKS_SHOWN);
};

/** Below the standard first, then the never checked, then the rest: what needs somebody stands on top. */
const rankOf = (card: AreaCardData) => (card.below ? 0 : card.score === undefined ? 1 : 2);

/** Every area of every plan as a card, worst first; equal scores by whose check comes sooner, then by code. */
export const areaCards = (plans: FiveSLayoutPlan[], standings: AreaStanding[], today: string): AreaCardData[] => {
  const standingOf = new Map(standings.map((standing) => [standing.zoneId, standing]));
  return areasOf(plans)
    .map((area): AreaCardData => {
      const standing = standingOf.get(area.zone.id);
      const checks = checksOf(area.zone, standing);
      const score = checks[checks.length - 1]?.score;
      const before = checks[checks.length - 2]?.score;
      return {
        ...area,
        checks,
        score,
        change: score !== undefined && before !== undefined && score !== before ? Math.round(score - before) : undefined,
        below: isBelowStandard(score),
        redTags: getRedTagCount(area.zone),
        due: getAuditDueDate(area.zone),
        isDue: isAuditDue(area.zone, today),
        fixId: standing?.fixId,
      };
    })
    .sort(
      (a, b) =>
        rankOf(a) - rankOf(b) ||
        (a.score ?? 0) - (b.score ?? 0) ||
        a.due.localeCompare(b.due) ||
        a.zone.code.localeCompare(b.zone.code, undefined, { numeric: true }),
    );
};

/** The pills above the cards; null is every area. */
export type AreaFilter = 'below' | 'due' | 'tagged';
export const AREA_FILTERS: AreaFilter[] = ['below', 'due', 'tagged'];

const FILTERS: Record<AreaFilter, (card: AreaCardData) => boolean> = {
  below: (card) => card.below,
  due: (card) => card.isDue,
  tagged: (card) => card.redTags > 0,
};

export const cardsFor = (cards: AreaCardData[], filter: AreaFilter | null) => (filter ? cards.filter(FILTERS[filter]) : cards);

/**
 * The one button of a card: the check on the day it is due, the open fix while the area is below the standard, else
 * the check again for whoever wants one now. Somebody who may not check is offered the area's page.
 */
export const nextStepOf = (card: AreaCardData, canCheck: boolean): 'check' | 'fix' | 'open' => {
  if (canCheck && card.isDue) return 'check';
  if (card.below && card.fixId) return 'fix';
  return canCheck ? 'check' : 'open';
};

/** The area a scanned label opens (zoneLink.ts zoneUrl), or undefined when the code is no label of these areas. */
export const areaInLink = (text: string, areas: Area[]) => {
  const path = /\/zone\/[^/?#\s]+\/[^/?#\s]+/.exec(text)?.[0];
  return path ? areas.find(({ planId, zone }) => zonePath(planId, zone.id) === path) : undefined;
};

/** Cyrillic capitals that look like Latin ones, in the order of the Latin: «А05» typed on a Mongolian keyboard is A05. */
const LOOKALIKES = '\u0410\u0412\u0421\u0415\u041d\u041a\u041c\u041e\u0420\u0422\u0425';
const LATIN = 'ABCEHKMOPTX';
const plain = (text: string) =>
  text
    .trim()
    .toUpperCase()
    .replace(/./gu, (letter) => LATIN[LOOKALIKES.indexOf(letter)] ?? letter);

/** Areas somebody means by a code or a part of a name, an exact code first. */
export const areasNamed = (text: string, areas: Area[]) => {
  const asked = plain(text);
  if (!asked) return [];
  const exact = areas.filter(({ zone }) => plain(zone.code) === asked);
  return [
    ...exact,
    ...areas.filter((area) => !exact.includes(area) && (plain(area.zone.code).startsWith(asked) || plain(area.zone.name).includes(asked))),
  ];
};
