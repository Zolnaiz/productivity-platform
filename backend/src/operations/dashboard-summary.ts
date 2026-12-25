/**
 * The dashboard's figures: totals, a few rates and the latest work, from the
 * organization's records as OperationsService.dashboardSummary reads them.
 *
 * Kept apart from the service, which only loads the records, so
 * dashboard-summary.spec.ts can pin what an operator sees (their own work
 * only) and what "recent" means without a database.
 */
import { projectProgressPercent, sumRecordedHours } from './monthly-people';
import { Project } from './entities/project.entity';
import { WorkTask } from './entities/task.entity';
import { WorkLog } from './entities/work-log.entity';
import { TimeEntry } from './entities/time-entry.entity';
import { AuditRun } from './entities/audit-run.entity';
import { AssessmentResponse } from './entities/assessment-response.entity';
import { ExpenseItem } from './entities/expense.entity';

export interface DashboardRecords {
  projects: Project[];
  tasks: WorkTask[];
  workLogs: WorkLog[];
  timeEntries: TimeEntry[];
  auditRuns: AuditRun[];
  assessmentResponses: AssessmentResponse[];
  expenses: ExpenseItem[];
}

type Viewer = { id?: string; role?: string } | undefined;

const RECENT = 5;

const average = (values: number[]) =>
  values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0;

/*
 * The latest first. The records arrive in whatever order the database keeps
 * them, so taking the first five was five arbitrary rows, labelled recent.
 */
const latest = <T extends { createdAt?: Date | string | null }>(rows: T[]) =>
  [...rows]
    .sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime())
    .slice(0, RECENT);

export const dashboardFigures = (records: DashboardRecords, user: Viewer) => {
  // An operator ("user") sees their own work; everybody else sees the organization's.
  const ownOnly = user?.role === 'user';
  const mine = (owner: string | null | undefined) => !ownOnly || owner === user?.id;

  const tasks = records.tasks.filter((task) => mine(task.assigneeId));
  const workLogs = records.workLogs.filter((log) => mine(log.userId));
  const timeEntries = records.timeEntries.filter((entry) => mine(entry.userId));
  const auditRuns = records.auditRuns.filter((run) => mine(run.auditorId));
  const assessments = records.assessmentResponses.filter((response) => mine(response.respondentId));
  const expenses = records.expenses.filter((expense) => mine(expense.submittedBy));
  const projects = records.projects.filter(
    (project) => !ownOnly || project.ownerId === user?.id || tasks.some((task) => task.projectId === project.id),
  );

  const completedTasks = tasks.filter((task) => task.status === 'done').length;

  return {
    totals: {
      projects: projects.length,
      tasks: tasks.length,
      completedTasks,
      workLogs: workLogs.length,
      totalHours: sumRecordedHours(workLogs, timeEntries),
      auditRuns: auditRuns.length,
      assessmentResponses: assessments.length,
      approvedExpenseTotal: expenses
        .filter((expense) => expense.status === 'approved')
        .reduce((sum, expense) => sum + Number(expense.amount || 0), 0),
    },
    kpis: {
      taskCompletionRate: tasks.length ? Math.round((completedTasks / tasks.length) * 100) : 0,
      // Counted from the tasks, the same way the projects page counts it. This
      // used to average `project.progress` - a figure somebody set with a
      // slider - and report it as measured progress.
      averageProjectProgress: average(projects.map((project) => projectProgressPercent(project, tasks))),
      averageAuditScore: average(auditRuns.map((run) => Number(run.score || 0))),
      averageAssessmentScore: average(assessments.map((response) => Number(response.score || 0))),
    },
    recent: {
      // By their tasks, as the average above: the typed figure read 0% beside a project the projects page had at 100%.
      projects: latest(projects).map((project) => ({ ...project, progress: projectProgressPercent(project, tasks) })),
      tasks: latest(tasks),
      workLogs: latest(workLogs),
      auditRuns: latest(auditRuns),
    },
  };
};
