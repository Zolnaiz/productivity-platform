/**
 * How each 5S area has been doing (GET /five-s-areas): its last checks, oldest first, and the fix a failing check
 * raised while that fix is still open. The areas page draws one card from one entry (admin-web components/fives/
 * AreaCard.tsx); who owns the area and when it is due stand on its plan. A pure function over the rows AuditRecords
 * reads (audit-records.ts findAreaStanding), so the rule can be tested without a database.
 */
import { AuditRun } from './entities/audit-run.entity';

/** How many checks a card draws. */
export const CHECKS_SHOWN = 12;
/** How far back they are looked for: an area checked once a month has its twelve inside a year. */
export const CHECKS_SINCE_DAYS = 400;

export type CheckRow = Pick<AuditRun, 'id' | 'zoneId' | 'score' | 'createdAt'>;

export interface AreaStanding {
  zoneId: string;
  /** Oldest first, the last one being how the area stands now. */
  checks: Array<{ id: string; score: number; on: string }>;
  /** The task to open to see the area being put right; absent when nothing is open, or it is not this person's to see. */
  fixId?: string;
}

/** `rows` come newest first; `fixes` is the open fix by area id. */
export const standingOf = (rows: CheckRow[], fixes: Map<string, { id: string }>): AreaStanding[] => {
  const areas = new Map<string, CheckRow[]>();
  for (const row of rows) {
    if (!row.zoneId) continue;
    const checks = areas.get(row.zoneId) ?? [];
    if (checks.length < CHECKS_SHOWN) checks.push(row);
    areas.set(row.zoneId, checks);
  }
  // An area whose fix is older than its last check in the window still has something to open.
  for (const zoneId of fixes.keys()) if (!areas.has(zoneId)) areas.set(zoneId, []);

  return [...areas].map(([zoneId, checks]) => ({
    zoneId,
    checks: checks.reverse().map(({ id, score, createdAt }) => ({ id, score: Number(score) || 0, on: createdAt.toISOString() })),
    ...(fixes.has(zoneId) ? { fixId: fixes.get(zoneId)!.id } : {}),
  }));
};
