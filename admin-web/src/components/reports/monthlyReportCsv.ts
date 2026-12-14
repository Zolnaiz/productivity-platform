/**
 * The monthly report as rows for its CSV file, and the per-person rows that
 * both the page's table and the file are built from.
 *
 * Split out of MonthlyReportPage, which loads the month and draws it; these
 * are pure, so monthlyReportCsv.test.ts pins what goes into the file. The
 * file itself is written by utils/csvFile (quoting, byte-order mark).
 */
import type { TFunction } from 'i18next';
import { MonthlyPerson, OperationsMonthlyReport } from '../../types/operations.types';
import { TeamUser, memberName } from '../../types/people.types';
import { CsvCell } from '../../utils/csvFile';
import { DepartmentMonth } from './monthlyDepartments';
import { measurementCsvRows } from './monthlyMeasurements';
import { SiteMonth } from './monthlySites';

export interface PersonRow {
  userId: string;
  name: string;
  /** What they recorded in the month; absent for somebody who recorded nothing. */
  month?: MonthlyPerson;
}

/**
 * One row per person: what they did, and a name to put on it.
 *
 * People with nothing recorded appear at the bottom with zeros rather than
 * being left out. A month in which somebody logged nothing is a fact about the
 * month — sometimes it means they were on leave, sometimes it means the
 * recording is not happening — and dropping them hides both. Somebody in the
 * records who is no longer on the staff list still worked, under their id.
 */
export const namePeople = (recorded: MonthlyPerson[], members: TeamUser[]): PersonRow[] => {
  const byId = new Map(recorded.map((person) => [person.userId, person]));
  const named = members.map((member) => ({ userId: member.id, name: memberName(member), month: byId.get(member.id) }));
  const departed = recorded
    .filter((person) => !members.some((member) => member.id === person.userId))
    .map((person) => ({ userId: person.userId, name: person.userId, month: person }));
  const weight = (row: PersonRow) => (row.month?.completedTasks ?? 0) + (row.month?.hours ?? 0);

  return [...named, ...departed].sort((a, b) => weight(b) - weight(a));
};

export interface MonthlyReportCsvInput {
  report: OperationsMonthlyReport;
  people: PersonRow[];
  departments: DepartmentMonth[];
  sites: SiteMonth[];
  /** Assessment answers under the passing score: each one needs a follow-up. */
  improvementActions: number;
}

/** Every row of the month's CSV file, in the reader's language. */
export const monthlyReportCsvRows = (
  { report, people, departments, sites, improvementActions }: MonthlyReportCsvInput,
  t: TFunction,
): CsvCell[][] => {
  const c = (key: string, options?: Record<string, unknown>) => t(`reportCsv.${key}`, options);

  return [
    [c('metric'), c('value')],
    [c('period'), report.period],
    // A copy that does not say whether it can still change is one nobody can
    // compare with another.
    [c('status'), report.closed ? c('closedOn', { date: String(report.closed.at).slice(0, 10) }) : c('open')],
    [c('projects'), report.totals.projects],
    [c('tasks'), report.totals.tasks],
    [c('completedTasks'), report.totals.completedTasks],
    [c('taskCompletionRate'), `${report.kpis.completionRate}%`],
    [c('dailyGoals'), report.totals.dailyGoals],
    [c('completedDailyGoals'), report.totals.completedDailyGoals],
    [c('dailyGoalCompletionRate'), `${report.kpis.dailyGoalCompletionRate}%`],
    [c('trackedHours'), report.totals.totalHours],
    [c('workLogs'), report.totals.workLogs],
    [c('auditRuns'), report.totals.auditRuns],
    [c('assessmentResponses'), report.totals.assessmentResponses],
    [c('averageAssessmentScore'), `${report.kpis.averageAssessmentScore}%`],
    [c('approvedExpenses'), report.totals.approvedExpenseTotal],
    [c('pendingExpenses'), report.totals.pendingExpenseTotal],
    [c('improvementActions'), improvementActions],
    [c('averageProjectProgress'), `${report.kpis.averageProjectProgress}%`],
    [],
    ...measurementCsvRows(report.measurements, t),
    [],
    // The per-person rows go in the same file: a monthly report that has to be
    // read on screen and re-typed to be shared is not a report.
    ['person', 'tasksDone', 'tasksAssigned', 'hours', 'workLogs', 'dailyGoalsDone', 'dailyGoals', 'audits', 'assessments'].map((key) => c(key)),
    ...people.map((row) => [
      row.name,
      row.month?.completedTasks ?? 0,
      row.month?.assignedTasks ?? 0,
      (row.month?.hours ?? 0).toFixed(1),
      row.month?.workLogs ?? 0,
      row.month?.completedDailyGoals ?? 0,
      row.month?.dailyGoals ?? 0,
      row.month?.auditRuns ?? 0,
      row.month?.assessments ?? 0,
    ]),
    [],
    // And the same month along the other axis. A department outlasts the
    // people in it, so this is the half of the report that can be compared with
    // last year's.
    ['department', 'people', 'tasksDone', 'hours', 'audits', 'fiveSAreas', 'averageFiveSScore', 'openRedTags', 'auditsDue'].map((key) => c(key)),
    ...departments.map((row) => [
      row.departmentId ? row.name : c('unassigned'),
      row.people,
      row.completedTasks,
      row.hours.toFixed(1),
      row.auditRuns,
      row.zones,
      row.averageAuditScore === undefined ? '' : `${row.averageAuditScore}%`,
      row.openRedTags,
      row.auditsDue,
    ]),
    [],
    // And by building, which is the axis a plant with more than one of them is
    // actually run along.
    ['site', 'floors', 'fiveSAreas', 'averageFiveSScore', 'openRedTags', 'auditsDue'].map((key) => c(key)),
    ...sites.map((row) => [
      row.site || c('noSite'),
      row.floors,
      row.zones,
      row.averageAuditScore === undefined ? '' : `${row.averageAuditScore}%`,
      row.openRedTags,
      row.auditsDue,
    ]),
  ];
};
