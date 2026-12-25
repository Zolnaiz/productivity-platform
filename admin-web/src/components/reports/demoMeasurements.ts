/**
 * K1, K2 and K3 of the demo workspace, for a month or a week (services/operationsDemoReports.ts and the weekly table).
 * A real workspace is measured by the server (backend monthly-measurements.ts); this repeats its three simplest rules
 * so the demo's report has figures to show. K4, K6 and record linkage are left out: the demo keeps nothing to count
 * them from, and a dash is truer than an invented number.
 */
import type { AuditRun, MonthlyMeasurements, PersonDelivery, ReportMeasurement, WorkTask } from '../../types/operations.types';
import { dayOfStamp } from '../../utils/localDay';

const DAY_MS = 24 * 60 * 60 * 1000;
const round1 = (value: number) => Math.round(value * 10) / 10;
const none: ReportMeasurement = { value: null, numerator: 0, denominator: 0, excluded: 0 };

export const demoMeasurements = (
  tasks: WorkTask[],
  auditRuns: AuditRun[],
  period: { from: string; to: string },
  today: string,
): { measurements: MonthlyMeasurements; delivery: PersonDelivery[] } => {
  const within = (day: string) => day >= period.from && day <= period.to;
  const referenceDay = period.to < today ? period.to : today;
  const finishedOn = (task: WorkTask) => (task.status === 'done' ? dayOfStamp(task.completedAt) : '');
  const dueOf = (task: WorkTask) => dayOfStamp(task.dueDate);

  const dated = tasks.filter((task) => dueOf(task) && within(finishedOn(task)));
  const onTime = dated.filter((task) => finishedOn(task) <= dueOf(task));
  const late = tasks
    .filter((task) => {
      if (task.status === 'backlog' || !dueOf(task) || dueOf(task) >= referenceDay) return false;
      return task.status === 'done' ? finishedOn(task) > referenceDay : true;
    })
    .map((task) => ({
      id: task.id,
      title: task.title,
      dueDate: dueOf(task),
      days: Math.round((Date.parse(referenceDay) - Date.parse(dueOf(task))) / DAY_MS),
      owner: task.assigneeId ?? null,
    }))
    .sort((a, b) => b.days - a.days);
  const scores = auditRuns.filter((run) => run.zoneId && run.status !== 'draft' && within(dayOfStamp(run.createdAt))).map((run) => Number(run.score) || 0);

  const mean = (sum: number, count: number, scale = 1): ReportMeasurement => ({ value: count ? round1((sum / count) * scale) : null, numerator: sum, denominator: count, excluded: 0 });
  const owners = [...new Set([...dated.map((task) => task.assigneeId ?? null), ...late.map((task) => task.owner)])];
  const ownedBy = (userId: string | null) => (task: WorkTask) => (task.assigneeId ?? null) === userId;

  return {
    measurements: {
      version: 2,
      timeZone: 'Asia/Ulaanbaatar',
      referenceDay,
      onTimeDelivery: mean(onTime.length, dated.length, 100),
      lateWork: mean(late.reduce((sum, task) => sum + task.days, 0), late.length),
      zoneAuditScore: mean(scores.reduce((sum, score) => sum + score, 0), scores.length),
      workLinkage: none,
      evidence: { lateWork: late.map(({ owner: _owner, ...task }) => task), fixClosureDays: [], checkinMissing: [] },
    },
    delivery: owners.map((userId) => ({
      userId,
      onTime: onTime.filter(ownedBy(userId)).length,
      dated: dated.filter(ownedBy(userId)).length,
      late: late.filter((task) => task.owner === userId).length,
    })),
  };
};
