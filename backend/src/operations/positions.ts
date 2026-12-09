/**
 * Positions as their own records (PLAN_V2 M1 "Албан тушаал"): a position has a name, a unit (department), a job
 * family and grade (M5, jobs.ts), a number of seats (headcount), and the position it reports to. A person holds one
 * main position (users.position, as before) and may hold a few extra ones besides (the 5S coordinator, a safety
 * officer) - each extra kept with when it started and ended, so the history stays.
 *
 * The position row is position_requirements (one per title, keyed by skills.ts positionKey); this file adds the rules
 * for its place in the structure and for who holds it:
 *
 *   reports-to   a position never reports to itself or, through others, to one below it (no loop)
 *   seats        filled = people whose main position it is; open = headcount - filled; over when filled > headcount
 *   extras       at most MAX_EXTRAS open at once per person, never their main position, never the same one twice
 *
 * Pure functions; PositionsService loads and saves; positions.spec.ts states the rules.
 */
import { positionKey } from './skills';

export const MAX_HEADCOUNT = 999;
export const MAX_EXTRAS = 5;
/** Deeper than any real organisation; a guard so a bad row can never send the tree walk round for ever. */
const MAX_DEPTH = 50;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The structure fields of a position as sent; a field left out stays undefined, so only what was sent changes. */
export interface PlaceInput {
  departmentId?: string | null;
  headcount?: number | null;
  reportsTo?: string | null;
}

/**
 * The structure fields cleaned, or a field name when one is wrong: a department that is not an id, a headcount that
 * is not a whole 0-999, a reports-to that is empty text. Null clears a field.
 */
export const cleanPlace = (input: Record<string, unknown>): PlaceInput | { invalid: string } => {
  const place: PlaceInput = {};
  if (input.departmentId !== undefined) {
    if (input.departmentId === null || input.departmentId === '') place.departmentId = null;
    else if (typeof input.departmentId === 'string' && UUID.test(input.departmentId)) place.departmentId = input.departmentId;
    else return { invalid: 'departmentId' };
  }
  if (input.headcount !== undefined) {
    if (input.headcount === null || input.headcount === '') place.headcount = null;
    else {
      const count = Number(input.headcount);
      if (!Number.isInteger(count) || count < 0 || count > MAX_HEADCOUNT) return { invalid: 'headcount' };
      place.headcount = count;
    }
  }
  if (input.reportsTo !== undefined) {
    if (input.reportsTo === null || input.reportsTo === '') place.reportsTo = null;
    else if (typeof input.reportsTo === 'string' && positionKey(input.reportsTo)) place.reportsTo = positionKey(input.reportsTo).slice(0, 120);
    else return { invalid: 'reportsTo' };
  }
  return place;
};

export interface PositionNode {
  positionKey: string;
  reportsToKey?: string | null;
}

/**
 * Whether making `key` report to `parentKey` would close a loop: the parent is the position itself, or the parent
 * already reports (through any number of others) to it. An unknown parent is no loop; the service checks it exists.
 */
export const makesLoop = (positions: PositionNode[], key: string, parentKey: string | null | undefined): boolean => {
  if (!parentKey) return false;
  const parentOf = new Map(positions.map((row) => [row.positionKey, row.reportsToKey ?? null]));
  let current: string | null = parentKey;
  for (let depth = 0; current && depth < MAX_DEPTH; depth += 1) {
    if (current === key) return true;
    current = parentOf.get(current) ?? null;
  }
  return Boolean(current);
};

export interface Seats {
  headcount: number | null;
  filled: number;
  /** Seats not taken; null when the position has no headcount set. */
  open: number | null;
  /** More people hold it than it has seats. */
  over: boolean;
}

/** How a position's seats are taken by the people whose main position it is; extra holders take no seat. */
export const seats = (headcount: number | null | undefined, filled: number): Seats => {
  const count = typeof headcount === 'number' ? headcount : null;
  return { headcount: count, filled, open: count === null ? null : Math.max(0, count - filled), over: count !== null && filled > count };
};

export interface TreeNode<T> {
  row: T;
  children: Array<TreeNode<T>>;
}

/**
 * The positions as a tree by reports-to, each level by title. A position whose parent is missing (removed, or never
 * a row) is shown at the top rather than lost; a loop left by old data is broken at the position met second.
 */
export const positionTree = <T extends PositionNode & { position: string }>(rows: T[]): Array<TreeNode<T>> => {
  const keys = new Set(rows.map((row) => row.positionKey));
  const byParent = new Map<string | null, T[]>();
  for (const row of rows) {
    const parent = row.reportsToKey && keys.has(row.reportsToKey) && row.reportsToKey !== row.positionKey ? row.reportsToKey : null;
    byParent.set(parent, [...(byParent.get(parent) ?? []), row]);
  }
  const seen = new Set<string>();
  const build = (parent: string | null): Array<TreeNode<T>> =>
    (byParent.get(parent) ?? [])
      .filter((row) => !seen.has(row.positionKey))
      .sort((a, b) => a.position.localeCompare(b.position))
      .map((row) => {
        seen.add(row.positionKey);
        return { row, children: build(row.positionKey) };
      });
  const tree = build(null);
  // Rows only reachable through a loop never hang under null: put them at the top too.
  const stranded = rows.filter((row) => !seen.has(row.positionKey)).sort((a, b) => a.position.localeCompare(b.position));
  for (const row of stranded) {
    if (seen.has(row.positionKey)) continue;
    seen.add(row.positionKey);
    tree.push({ row, children: build(row.positionKey) });
  }
  return tree;
};

export interface ExtraLike {
  userId: string;
  positionKey: string;
  endedAt?: Date | string | null;
}

export type ExtraRefusal = 'main_position' | 'already_held' | 'too_many';

/**
 * Whether a person may take `key` as an extra position: not their main one, not one they already hold as an extra,
 * and not past MAX_EXTRAS open at once. Ended extras do not count.
 */
export const extraRefusal = (person: { id: string; position?: string | null }, key: string, extras: ExtraLike[]): ExtraRefusal | null => {
  if (positionKey(person.position) === key) return 'main_position';
  const open = extras.filter((extra) => extra.userId === person.id && !extra.endedAt);
  if (open.some((extra) => extra.positionKey === key)) return 'already_held';
  return open.length >= MAX_EXTRAS ? 'too_many' : null;
};
