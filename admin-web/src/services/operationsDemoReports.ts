/**
 * Reports for the demo workspace: the summary, the monthly report, and the
 * close / reopen / history flow, all computed from the demo store.
 *
 * `operations.service` returns these when it is not calling the API.
 */
import { readDemo } from './operationsDemoStore';
import { AuditRun, ClosedMonth, MonthHistory, MonthVersion, OperationsMonthlyReport, OperationsSummary, Project, TimeEntry, WorkLog, WorkTask } from '../types/operations.types';
import { DailyGoal } from '../types/productivity.types';
import { summarisePeople } from '../components/reports/monthlyPeople';
import { completionMonth, doneByEndOf, plannedMonth } from '../components/reports/taskCompletion';
import { demoMeasurements } from '../components/reports/demoMeasurements';
import { headlineFigures } from '../components/reports/monthHistory';
import { localDay, localMonth } from '../utils/localDay';

export const currentMonth = () => localMonth();

export const inMonth = (value: string | undefined, month: string) => Boolean(value && value.slice(0, 7) === month);

export const buildSummary = (): OperationsSummary => {
  const projects = readDemo<Project>('projects');
  const tasks = readDemo<WorkTask>('tasks');
  const workLogs = readDemo<WorkLog>('workLogs');
  const timeEntries = readDemo<TimeEntry>('timeEntries');
  const auditRuns = readDemo<AuditRun>('auditRuns');
  const completedTasks = tasks.filter((task) => task.status === 'done').length;
  const totalHours = timeEntries.reduce((sum, entry) => sum + Number(entry.hours || 0), 0);
  // Counted from the tasks, the same rule the projects page and the server
  // use. `project.progress` is a figure somebody set with a slider.
  const averageProjectProgress = projects.length
    ? Math.round(
        projects.reduce((sum, project) => {
          const mine = tasks.filter((task) => task.projectId === project.id);
          if (!mine.length) return sum + Number(project.progress || 0);

          return sum + Math.round((mine.filter((task) => task.status === 'done').length / mine.length) * 100);
        }, 0) / projects.length,
      )
    : 0;

  const averageAuditScore = auditRuns.length
    ? Math.round(auditRuns.reduce((sum, run) => sum + Number(run.score || 0), 0) / auditRuns.length)
    : 0;

  return {
    totals: {
      projects: projects.length,
      tasks: tasks.length,
      completedTasks,
      workLogs: workLogs.length,
      totalHours,
      auditRuns: auditRuns.length,
    },
    kpis: {
      taskCompletionRate: tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0,
      averageProjectProgress,
      averageAuditScore,
    },
    recent: {
      projects: projects.slice(0, 5),
      tasks: tasks.slice(0, 5),
      workLogs: workLogs.slice(0, 5),
      auditRuns: auditRuns.slice(0, 5),
    },
  };
};

export const buildMonthlyReport = (month = currentMonth()): OperationsMonthlyReport => {
  const projects = readDemo<Project>('projects');
  const tasks = readDemo<WorkTask>('tasks');
  const workLogs = readDemo<WorkLog>('workLogs').filter((log) => inMonth(log.logDate, month));
  const timeEntries = readDemo<TimeEntry>('timeEntries').filter((entry) => inMonth(entry.workDate, month));
  const dailyGoals = readDemo<DailyGoal>('goals').filter((goal) => inMonth(goal.date, month));
  const auditRuns = readDemo<AuditRun>('auditRuns').filter((run) => inMonth(run.createdAt, month));
  // The server's rule: a month is about the tasks planned for it and the
  // tasks finished in it, and a task counts as finished in the month it was.
  const monthlyTasks = tasks.filter((task) => plannedMonth(task) === month || completionMonth(task) === month);
  const completedTasks = monthlyTasks.filter((task) => completionMonth(task) === month);
  const plannedTasks = monthlyTasks.filter((task) => plannedMonth(task) === month);
  const plannedDone = plannedTasks.filter((task) => doneByEndOf(task, month));
  const completedDailyGoals = dailyGoals.filter((goal) => goal.completed);
  const totalHours = timeEntries.reduce((sum, entry) => sum + Number(entry.hours || 0), 0);
  const averageProjectProgress = projects.length
    ? Math.round(projects.reduce((sum, project) => sum + Number(project.progress || 0), 0) / projects.length)
    : 0;

  const [year, number] = month.split('-').map(Number);
  const period = { from: `${month}-01`, to: localDay(new Date(year, number, 0)) };

  return {
    period: month,
    ...demoMeasurements(tasks, readDemo<AuditRun>('auditRuns'), period, localDay()),
    // The demo builds its report in the browser, so it groups the records by
    // person here rather than being handed the answer by the server.
    people: summarisePeople({
      tasks: monthlyTasks.map((task) => ({ ...task, finishedInPeriod: completionMonth(task) === month })),
      workLogs,
      timeEntries,
      auditRuns,
    }),
    totals: {
      projects: projects.length,
      tasks: monthlyTasks.length,
      completedTasks: completedTasks.length,
      plannedTasks: plannedTasks.length,
      plannedCompleted: plannedDone.length,
      workLogs: workLogs.length,
      totalHours,
      auditRuns: auditRuns.length,
      assessmentResponses: 0,
      expenses: 0,
      dailyGoals: dailyGoals.length,
      completedDailyGoals: completedDailyGoals.length,
      approvedExpenseTotal: 0,
      pendingExpenseTotal: 0,
    },
    kpis: {
      completionRate: plannedTasks.length ? Math.round((plannedDone.length / plannedTasks.length) * 100) : 0,
      dailyGoalCompletionRate: dailyGoals.length ? Math.round((completedDailyGoals.length / dailyGoals.length) * 100) : 0,
      averageProjectProgress,
      averageAssessmentScore: 0,
    },
    completedTasks,
    workLogs,
    timeEntries,
    projects,
    dailyGoals,
    assessmentResponses: [],
    expenses: [],
  };
};

/*
  Closed months in the demo. The demo has one viewer, so it keeps the finished
  report rather than the records the server keeps; what it shows is the same:
  a month that stops moving once it is closed.
*/
export const demoClosesKey = 'productivity-demo-month-closes';

export type DemoClose = ClosedMonth & { report: OperationsMonthlyReport };

export const readDemoCloses = (): DemoClose[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(demoClosesKey) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const writeDemoCloses = (closes: DemoClose[]) => {
  try {
    localStorage.setItem(demoClosesKey, JSON.stringify(closes));
  } catch {
    // A demo that cannot store its closes still shows the live month.
  }
};

export const demoMonthlyReport = (month = currentMonth()): OperationsMonthlyReport => {
  const closed = readDemoCloses().find((entry) => entry.period === month);

  return closed
    ? { ...closed.report, closed: { at: closed.closedAt, by: closed.closedBy } }
    : { ...buildMonthlyReport(month), closed: null };
};

/** Mirrors `ReportArchiveService.closeMonth`, including its refusal. */
export const closeDemoMonth = (month: string) => {
  if (month >= currentMonth()) {
    throw Object.assign(new Error('REPORT_MONTH_NOT_ENDED'), {
      response: { status: 409, data: { errorCode: 'REPORT_MONTH_NOT_ENDED' } },
    });
  }

  const closes = readDemoCloses();
  if (!closes.some((entry) => entry.period === month)) {
    writeDemoCloses([
      ...closes,
      { period: month, closedAt: new Date().toISOString(), closedBy: 'u1', report: buildMonthlyReport(month) },
    ]);
  }

  return demoMonthlyReport(month);
};

export const demoReopenedKey = 'demo-monthly-reopened';

export type DemoReopened = MonthVersion & { period: string };

export const readDemoReopened = (): DemoReopened[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(demoReopenedKey) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/** Mirrors `ReportArchiveService.reopenMonth`: the closed copy is kept, with who and why. */
export const reopenDemoMonth = (month: string, reason: string) => {
  const closed = readDemoCloses().find((entry) => entry.period === month);
  writeDemoCloses(readDemoCloses().filter((entry) => entry.period !== month));

  if (closed) {
    try {
      localStorage.setItem(
        demoReopenedKey,
        JSON.stringify([
          ...readDemoReopened(),
          {
            period: month,
            closedAt: closed.closedAt,
            closedBy: closed.closedBy,
            reopenedAt: new Date().toISOString(),
            reopenedBy: 'u1',
            reopenReason: reason,
            figures: headlineFigures(closed.report),
          },
        ]),
      );
    } catch {
      // A demo that cannot store the history still reopens the month.
    }
  }

  return demoMonthlyReport(month);
};

export const demoMonthHistory = (month: string): MonthHistory => {
  const current = demoMonthlyReport(month);

  return {
    period: month,
    versions: readDemoReopened()
      .filter((version) => version.period === month)
      .map(({ period: _period, ...version }) => version),
    current: { closed: current.closed ?? null, figures: headlineFigures(current) },
  };
};
