/**
 * Server rules the demo workspace repeats: audit scores repainting areas,
 * follow-up tasks, findings closed by finished tasks.
 *
 * Called by `operations.service` after the matching demo write.
 */
import { planHoldingZone, readDemoPlans, replaceDemoPlan, writeDemoPlans } from './demoPlanStore';
import { createDemo, readDemo } from './operationsDemoStore';
import { AuditRun, WorkTask } from '../types/operations.types';
import { daysFromToday } from '../utils/localDay';

/**
 * Demo mirrors of rules the server enforces.
 *
 * The demo workspace never reaches the API, so any rule a page depends on has
 * to exist here too. Leaving one out does not fail loudly — the screen simply
 * does less than the product does, and the demo is what most people see first.
 *
 * Each mirror below names the server method it stands in for.
 */
/**
 * The demo plan holding a zone.
 *
 * Not the first plan stored: an audit recorded against an area upstairs must
 * not repaint the ground floor. The server learned that when a building first
 * got a second plan, and the demo kept the old behaviour because it held only
 * one — which is no longer true.
 */
export const readDemoPlan = (zoneId?: string): Record<string, any> | null => {
  const plans = readDemoPlans<Record<string, any>>() ?? [];

  return (zoneId ? planHoldingZone(plans, zoneId) : plans[0]) ?? null;
};

export const writeDemoPlan = (plan: Record<string, any>) => {
  const plans = readDemoPlans<Record<string, any>>() ?? [];

  writeDemoPlans(replaceDemoPlan(plans, plan));
};

/** Mirrors `OperationsService.applyAuditScoreToZone`. */
/** The same marks the server keeps; see `operations.service.ts` there. */
export const DEMO_PASSING_SCORE = 85;
export const DEMO_URGENT_SCORE = 70;

export const applyDemoAuditScoreToZone = (run: Partial<AuditRun> | undefined) => {
  if (!run?.zoneId || run.status === 'draft') return;

  const plan = readDemoPlan(run.zoneId);
  if (!plan?.zones) return;

  const auditedAt = new Date().toISOString();
  let matched = false;

  plan.zones = plan.zones.map((zone: Record<string, any>) => {
    if (zone.id !== run.zoneId) return zone;

    matched = true;
    const score = Number(run.score) || 0;

    // A layered audit resets its own layer's clock as well as the zone's
    // overall condition, because the layers run independently.
    const tierAudits = run.tier
      ? { ...(zone.tierAudits ?? {}), [String(run.tier)]: { lastAuditAt: auditedAt, lastAuditScore: score } }
      : zone.tierAudits;

    return {
      ...zone,
      ...(tierAudits ? { tierAudits } : {}),
      lastAuditScore: score,
      lastAuditAt: auditedAt,
      baselineScore: zone.baselineScore ?? score,
      baselineAt: zone.baselineAt ?? auditedAt,
    };
  });

  if (matched) writeDemoPlan(plan);
};

/**
 * Mirrors `OperationsService.correctiveWorkFor`.
 *
 * The demo workspace has no server, so the half of the 5S loop that lives on
 * the server has to live here too — otherwise the one place a new customer
 * looks first is the one place a failing audit leads to nothing.
 */
export const raiseDemoFollowUp = (run: Partial<AuditRun> | undefined) => {
  const score = Number(run?.score) || 0;

  if (!run?.id || run.status === 'draft' || score >= DEMO_PASSING_SCORE) {
    return null;
  }

  // One open task per finding, and per area however often it fails: the server's rule.
  const walksHere = readDemo<AuditRun>('auditRuns')
    .filter((item) => item.id === run.id || (run.zoneId && item.zoneId === run.zoneId))
    .map((item) => item.id);
  const existing = readDemo<WorkTask>('tasks').find(
    (task) => task.sourceType === 'audit_run' && task.status !== 'done' && walksHere.includes(task.sourceId ?? ''),
  );

  if (existing) {
    return existing;
  }

  const zone = (readDemoPlan(run.zoneId)?.zones ?? []).find(
    (item: Record<string, any>) => item.id === run.zoneId,
  );
  const place = zone
    ? [zone.code, zone.name].filter(Boolean).join(' - ')
    : run.location || 'the audited area';

  return createDemo<WorkTask>('tasks', {
    title: `5S follow-up: ${place}`,
    titleKey: 'raised.auditFollowUp',
    titleParams: { place },
    description: `The audit scored ${score}%. The standard for this area is ${DEMO_PASSING_SCORE}%.`,
    descriptionKey: 'raised.auditFollowUpBody',
    descriptionParams: { date: daysFromToday(0), score, standard: DEMO_PASSING_SCORE },
    assigneeId: zone?.ownerId,
    sourceType: 'audit_run',
    sourceId: run.id,
    status: 'todo',
    priority: score < DEMO_URGENT_SCORE ? 'high' : 'medium',
    dueDate: daysFromToday(7),
    estimatedHours: 2,
    actualHours: 0,
  } as Partial<WorkTask>);
};

/** Mirrors `OperationsService.closeFindingForCompletedTask`. */
export const closeDemoFindingForTask = (task: Partial<WorkTask> | undefined) => {
  if (task?.status !== 'done' || task.sourceType !== 'five_s_red_tag' || !task.sourceId) {
    return;
  }

  /*
    The plan carrying this red tag, across every floor — the tag's id is all
    the finished task knows, and with more than one plan the first one is
    simply the wrong place to look.
  */
  const plan = (readDemoPlans<Record<string, any>>() ?? []).find((candidate) =>
    (candidate.zones ?? []).some((zone: Record<string, any>) =>
      (zone.redTags ?? []).some((redTag: Record<string, any>) => redTag.id === task.sourceId),
    ),
  );

  if (!plan?.zones) return;

  const closedAt = new Date().toISOString();
  let matched = false;

  plan.zones = plan.zones.map((zone: Record<string, any>) => {
    if (!Array.isArray(zone.redTags)) return zone;

    let changed = false;
    const redTags = zone.redTags.map((redTag: Record<string, any>) => {
      if (redTag.id !== task.sourceId || redTag.closedAt) return redTag;

      changed = true;
      matched = true;
      // Only `closedAt`. Disposed or returned is a decision somebody makes.
      return { ...redTag, closedAt };
    });

    return changed ? { ...zone, redTags } : zone;
  });

  if (matched) writeDemoPlan(plan);
};
