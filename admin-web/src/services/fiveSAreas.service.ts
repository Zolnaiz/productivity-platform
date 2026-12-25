/**
 * API client for how each 5S area has been standing: GET /five-s-areas, its last twelve checks without their answers
 * and the fix still open on it (backend operations/area-standing.ts). The areas page draws its cards from this and
 * the plans; the demo workspace works the same out of its own checks and tasks.
 */
import { AuditRun, WorkTask } from '../types/operations.types';
import { get, isDemoMode } from './api';
import { readDemo } from './operationsDemoStore';

export interface AreaCheck {
  score: number;
  /** When it was recorded: a timestamp, or a day for a score older than the checks themselves. */
  on: string;
}

export interface AreaStanding {
  zoneId: string;
  /** Oldest first. */
  checks: AreaCheck[];
  /** The open task that puts the area right, when this person may open it. */
  fixId?: string;
}

const CHECKS_SHOWN = 12;

/** Mirrors the server's standingOf and openFixes. */
const demoStanding = (): AreaStanding[] => {
  const runs = readDemo<AuditRun>('auditRuns').filter((run) => run.zoneId && run.status !== 'draft');
  const areaOf = new Map(runs.map((run) => [run.id, run.zoneId!]));
  const fixes = new Map(
    readDemo<WorkTask>('tasks')
      .filter((task) => task.sourceType === 'audit_run' && task.status !== 'done' && areaOf.has(task.sourceId ?? ''))
      .map((task) => [areaOf.get(task.sourceId!)!, task.id]),
  );
  return [...new Set(areaOf.values())].map((zoneId) => ({
    zoneId,
    checks: runs
      .filter((run) => run.zoneId === zoneId)
      .map((run) => ({ score: Number(run.score) || 0, on: run.createdAt ?? '' }))
      .sort((a, b) => a.on.localeCompare(b.on))
      .slice(-CHECKS_SHOWN),
    fixId: fixes.get(zoneId),
  }));
};

export const fiveSAreasService = {
  standing: async (): Promise<AreaStanding[]> => (isDemoMode() ? demoStanding() : get<AreaStanding[]>('/five-s-areas')),
};
