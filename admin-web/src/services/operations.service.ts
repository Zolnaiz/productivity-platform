/**
 * API client for operations: projects, tasks, work logs, audits, reports. Report figures are computed by the
 * pure modules it imports (taskCompletion, weeklyMeasurements, periodReport...). Without the API it answers
 * from the demo workspace in operationsDemoStore / operationsDemoRules / operationsDemoReports.
 */
import { del, get, isDemoMode, patch, post, shouldUseDemoFallback } from './api';
import {
  AuditTemplate,
  DayLogEntry,
  ImprovementVerification,
  AuditRun,
  ClosedMonth,
  MonthHistory,
  OperationsMonthlyReport,
  OperationsSummary,
  PeriodReport,
  Project,
  TimeEntry,
  WeeklyMeasurements,
  WorkLog,
  WorkTask,
} from '../types/operations.types';
import { combineMonths, monthsBetween } from '../components/reports/periodReport';
import { completionAfter } from '../components/reports/taskCompletion';
import { localDay } from '../components/progress/progressBoard';
import { localDay as todayLocal } from '../utils/localDay';
import { demoMeasurements } from '../components/reports/demoMeasurements';
import { demoWeeklyMeasurements } from '../components/reports/weeklyMeasurements';
// Demo workspace: stored records, the server rules it repeats, and its reports.
import { createDemo, deleteDemo, findOpenDemoTaskForSource, readDemo, updateDemo } from './operationsDemoStore';
import { applyDemoAuditScoreToZone, closeDemoFindingForTask, raiseDemoFollowUp } from './operationsDemoRules';
import {
  buildSummary,
  closeDemoMonth,
  demoMonthHistory,
  demoMonthlyReport,
  readDemoCloses,
  reopenDemoMonth,
} from './operationsDemoReports';

type ApiEnvelope<T> = T | { data: T; success?: boolean };

const unwrap = <T>(response: ApiEnvelope<T>): T => {
  if (response && typeof response === 'object' && 'data' in response) {
    return response.data as T;
  }

  return response as T;
};

const withoutClientScopedFields = <T extends { id?: string; organizationId?: string }>(data: Partial<T>) => {
  const payload = { ...data };
  delete payload.id;
  delete payload.organizationId;
  return payload;
};

/** The server's data; the demo's (built only when needed) in demo mode or where a dev build has no server. */
const fallback = async <T>(request: () => Promise<ApiEnvelope<T>>, demoData: () => T): Promise<T> => {
  if (isDemoMode()) {
    return demoData();
  }

  try {
    return unwrap(await request());
  } catch (error) {
    if (!shouldUseDemoFallback(error)) {
      // The server's own answer (403, 400, 404…), so the page can say what it
      // said; a new Error here made every refusal read as "offline".
      throw error;
    }
    return demoData();
  }
};

/** The demo's copy of the server's daily log: the note and its hours, linked so they are counted once. */
const saveDemoDailyLog = (data: Partial<WorkLog>) => {
  const workLog = createDemo<WorkLog>('workLogs', data);
  const timeEntry = createDemo<TimeEntry>('timeEntries', {
    userId: workLog.userId,
    projectId: workLog.projectId,
    taskId: workLog.taskId,
    workDate: workLog.logDate,
    hours: workLog.hours,
    note: workLog.summary,
    workLogId: workLog.id,
  });
  return { workLog, timeEntry };
};

export const operationsService = {
  getSummary: () => fallback<OperationsSummary>(() => get('/operations/summary'), buildSummary),
  getMonthlyReport: (month?: string) =>
    fallback<OperationsMonthlyReport>(
      () => get('/operations/monthly-report', month ? { month } : undefined),
      () => demoMonthlyReport(month),
    ),
  /** The pilot's weekly table: K1–K6 for each Monday-to-Sunday week, from and to as YYYY-MM-DD. */
  getWeeklyMeasurements: (from: string, to: string) =>
    fallback<WeeklyMeasurements>(
      () => get('/operations/weekly-measurements', { from, to }),
      () => demoWeeklyMeasurements(from, to, todayLocal(), (week) =>
          demoMeasurements(readDemo<WorkTask>('tasks'), readDemo<AuditRun>('auditRuns'), week, todayLocal()).measurements),
    ),
  getPeriodReport: (from: string, to: string) =>
    fallback<PeriodReport>(
      () => get('/operations/period-report', { from, to }),
      () => combineMonths(from, to, monthsBetween(from, to).map((month) => demoMonthlyReport(month))),
    ),
  getClosedMonths: () =>
    fallback<ClosedMonth[]>(
      () => get('/operations/monthly-closes'),
      () => readDemoCloses().map(({ period, closedAt, closedBy }) => ({ period, closedAt, closedBy })),
    ),
  closeMonth: (month: string) =>
    isDemoMode()
      ? Promise.resolve().then(() => closeDemoMonth(month))
      : post<OperationsMonthlyReport>('/operations/monthly-closes', { month }),
  reopenMonth: (month: string, reason: string) =>
    isDemoMode()
      ? Promise.resolve().then(() => reopenDemoMonth(month, reason))
      : post<OperationsMonthlyReport>(`/operations/monthly-closes/${month}/reopen`, { reason }),
  getMonthHistory: (month: string) =>
    fallback<MonthHistory>(() => get(`/operations/monthly-closes/${month}/history`), () => demoMonthHistory(month)),
  getProjects: () => fallback<Project[]>(() => get('/projects'), () => readDemo<Project>('projects')),
  createProject: (data: Partial<Project>) =>
    isDemoMode()
      ? Promise.resolve(createDemo<Project>('projects', data))
      : post<Project>('/projects', withoutClientScopedFields(data)),
  updateProject: (id: string, data: Partial<Project>) =>
    isDemoMode()
      ? Promise.resolve(updateDemo<Project>('projects', id, data))
      : patch<Project>(`/projects/${id}`, withoutClientScopedFields(data)),
  deleteProject: (id: string) =>
    isDemoMode() ? Promise.resolve(deleteDemo<Project>('projects', id)) : del<{ id: string; deleted: boolean }>(`/projects/${id}`),
  getTasks: () => fallback<WorkTask[]>(() => get('/tasks'), () => readDemo<WorkTask>('tasks')),
  createTask: (data: Partial<WorkTask>) =>
    isDemoMode()
      ? Promise.resolve(
          findOpenDemoTaskForSource(data) ??
            createDemo<WorkTask>('tasks', { ...data, completedAt: completionAfter(undefined, data) }),
        )
      : post<WorkTask>('/tasks', withoutClientScopedFields(data)),
  updateTask: (id: string, data: Partial<WorkTask>) => {
    if (!isDemoMode()) {
      return patch<WorkTask>(`/tasks/${id}`, withoutClientScopedFields(data));
    }

    const before = readDemo<WorkTask>('tasks').find((task) => task.id === id);
    // Mirrors the server's TaskRecords.updateTask: a task whose documents wait
    // for review keeps its holder until the review is decided.
    if (
      before?.reviewStatus === 'submitted' &&
      'assigneeId' in data &&
      (data.assigneeId ?? null) !== (before.assigneeId ?? null)
    ) {
      return Promise.reject({ response: { status: 409, data: { errorCode: 'DELIVERABLE_LOCKED' } } });
    }
    // The server stamps when a task was finished; the demo has to, or its
    // monthly report falls back to reading today's status.
    const updated = updateDemo<WorkTask>('tasks', id, {
      ...data,
      completedAt: completionAfter(before?.status, { ...before, ...data, completedAt: before?.completedAt }),
    });
    closeDemoFindingForTask(updated);

    return Promise.resolve(updated);
  },
  /** A line on one's own list (POST /tasks/mine): anybody who does work may add one, with no due date. */
  createOwnTask: (title: string) =>
    isDemoMode()
      ? Promise.resolve(
          createDemo<WorkTask>('tasks', { title: title.trim(), assigneeId: 'u1', reporterId: 'u1', sourceType: 'self', status: 'todo', priority: 'medium' }),
        )
      : post<WorkTask>('/tasks/mine', { title: title.trim() }),
  /** Takes a line one added oneself back off the list; work given by somebody else is refused. */
  removeOwnTask: (id: string) =>
    isDemoMode() ? Promise.resolve(deleteDemo<WorkTask>('tasks', id)) : del<{ id: string; deleted: boolean }>(`/tasks/mine/${id}`),
  deleteTask: (id: string) =>
    isDemoMode() ? Promise.resolve(deleteDemo<WorkTask>('tasks', id)) : del<{ id: string; deleted: boolean }>(`/tasks/${id}`),
  getWorkLogs: () => fallback<WorkLog[]>(() => get('/work-logs'), () => readDemo<WorkLog>('workLogs')),
  createWorkLog: (data: Partial<WorkLog>) =>
    isDemoMode()
      ? Promise.resolve(createDemo<WorkLog>('workLogs', data))
      : post<WorkLog>('/work-logs', withoutClientScopedFields(data)),
  createDailyWorkLog: (data: Partial<WorkLog>) =>
    isDemoMode()
      ? Promise.resolve(saveDemoDailyLog(data))
      : post<{ workLog: WorkLog; timeEntry: TimeEntry }>('/work-logs/daily', withoutClientScopedFields(data)),
  /** A whole day written up at once (POST /work-logs/day): every entry is saved, or none is. */
  createDayLog: (logDate: string, entries: DayLogEntry[]) =>
    isDemoMode()
      ? Promise.resolve(
          entries.map((entry) =>
            saveDemoDailyLog({
              ...entry,
              logDate,
              projectId: readDemo<WorkTask>('tasks').find((task) => task.id === entry.taskId)?.projectId,
              userId: 'u1',
            }),
          ),
        )
      : post<Array<{ workLog: WorkLog; timeEntry: TimeEntry }>>('/work-logs/day', { logDate, entries }),
  getTimeEntries: () => fallback<TimeEntry[]>(() => get('/time-entries'), () => readDemo<TimeEntry>('timeEntries')),
  createTimeEntry: (data: Partial<TimeEntry>) =>
    isDemoMode()
      ? Promise.resolve(createDemo<TimeEntry>('timeEntries', data))
      : post<TimeEntry>('/time-entries', withoutClientScopedFields(data)),
  getAuditTemplates: () =>
    fallback<AuditTemplate[]>(() => get('/audit-templates'), () => readDemo<AuditTemplate>('auditTemplates')),
  createAuditTemplate: (data: Partial<AuditTemplate>) =>
    isDemoMode()
      ? Promise.resolve(createDemo<AuditTemplate>('auditTemplates', data))
      : post<AuditTemplate>('/audit-templates', withoutClientScopedFields(data)),
  /** PDCA check: each audit-raised fix and what the next audit of its area found. */
  /** A manager's check that a finished 5S fix was done properly. */
  signOffFix: (taskId: string) =>
    isDemoMode() ? Promise.resolve(null) : post<WorkTask>(`/tasks/${taskId}/sign-off`),
  getImprovementVerification: () =>
    fallback<ImprovementVerification>(() => get('/operations/improvement-verification'), () => ({
      standard: 85,
      counts: { open: 0, doneUndated: 0, awaitingReaudit: 0, verified: 0, improved: 0, notImproved: 0 },
      verificationRate: { value: null, numerator: 0, denominator: 0, excluded: 0 },
      fixes: [],
    })),

  getAuditRuns: (zoneId?: string) =>
    fallback<AuditRun[]>(
      () => get('/audit-runs', zoneId ? { zoneId } : undefined),
      () => readDemo<AuditRun>('auditRuns').filter((run) => !zoneId || run.zoneId === zoneId),
    ),
  createAuditRun: (data: Partial<AuditRun>) => {
    if (!isDemoMode()) {
      return post<AuditRun>('/audit-runs', withoutClientScopedFields(data));
    }

    const run = createDemo<AuditRun>('auditRuns', data);
    applyDemoAuditScoreToZone(run);
    raiseDemoFollowUp(run);

    return Promise.resolve(run);
  },
  /**
   * Chases a failing run that raised no work, or raised it long ago.
   *
   * The wording of the task is the server's, not this screen's, so work raised
   * by hand and work raised by recording a run read the same in the list.
   */
  raiseAuditFollowUp: (runId: string) => {
    if (!isDemoMode()) {
      return post<WorkTask | null>(`/audit-runs/${runId}/follow-up`, {});
    }

    return Promise.resolve(
      raiseDemoFollowUp(readDemo<AuditRun>('auditRuns').find((run) => run.id === runId)),
    );
  },
  getCalendarEvents: async () => {
    const [projects, tasks, auditRuns] = await Promise.all([
      operationsService.getProjects(),
      operationsService.getTasks(),
      operationsService.getAuditRuns(),
    ]);

    return [
      ...projects
        .filter((project) => project.dueDate)
        .map((project) => ({
          id: `project-${project.id}`,
          date: (project.dueDate as string).slice(0, 10),
          type: 'project' as const,
          title: project.name,
          description: `${project.progress}% complete`,
          descriptionKey: 'actions.percentComplete',
          descriptionParams: { percent: project.progress },
          path: '/projects',
        })),
      ...tasks
        .filter((task) => task.dueDate)
        .map((task) => ({
          id: `task-${task.id}`,
          date: (task.dueDate as string).slice(0, 10),
          type: 'task' as const,
          title: task.title,
          titleKey: task.titleKey,
          titleParams: task.titleParams,
          description: task.status,
          descriptionKey: `actions.status.${task.status}`,
          path: `/tasks/${task.id}`,
        })),
      // On the day it was walked. Every audit used to land on today, so the
      // calendar showed the whole history of audits as happening now.
      ...auditRuns.map((run) => {
        const walked = (run as { createdAt?: string }).createdAt;
        return {
          id: `audit-${run.id}`,
          date: walked ? localDay(new Date(walked)) : localDay(new Date()),
          type: 'audit' as const,
          title: run.location || 'Audit run',
          titleKey: run.location ? undefined : 'actions.auditRun',
          description: `${run.score}% score`,
          descriptionKey: 'actions.percentScore',
          descriptionParams: { score: run.score },
          path: '/fives',
        };
      }),
    ].sort((a, b) => a.date.localeCompare(b.date));
  },
};

