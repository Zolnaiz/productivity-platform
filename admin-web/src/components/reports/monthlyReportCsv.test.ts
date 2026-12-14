/** Unit test for monthlyReportCsv.ts: who appears in the month, and what goes into its file. */
import { describe, expect, it } from 'vitest';
import type { TFunction } from 'i18next';
import { monthlyReportCsvRows, namePeople } from './monthlyReportCsv';
import { MonthlyPerson, OperationsMonthlyReport } from '../../types/operations.types';
import { TeamUser } from '../../types/people.types';

const person = (userId: string, completedTasks: number, hours: number) =>
  ({ userId, completedTasks, assignedTasks: completedTasks, hours, workLogs: 1, auditRuns: 0, assessments: 0 }) as MonthlyPerson;

const members = [
  { id: 'u1', firstName: 'Saran', lastName: 'Tuya' },
  { id: 'u2', firstName: 'Bat', lastName: 'Erdene' },
] as TeamUser[];

// Keys stand in for the words, so the rows can be read without a language.
const t = ((key: string, options?: Record<string, unknown>) => (options?.date ? `${key}:${options.date}` : key)) as unknown as TFunction;

describe('namePeople', () => {
  it('names everybody on the staff list, busiest first, with those who recorded nothing last', () => {
    const rows = namePeople([person('u2', 3, 10)], members);

    expect(rows.map((row) => row.name)).toEqual(['Bat Erdene', 'Saran Tuya']);
    expect(rows[1].month).toBeUndefined();
  });

  it('keeps somebody who has left under their id, since they still did the work', () => {
    const rows = namePeople([person('gone', 1, 2)], members);

    expect(rows.find((row) => row.userId === 'gone')?.name).toBe('gone');
  });
});

describe('monthlyReportCsvRows', () => {
  const report = {
    period: '2026-11',
    closed: { at: '2026-12-02T09:00:00Z', by: 'u1' },
    totals: { projects: 2, tasks: 10, completedTasks: 7, dailyGoals: 0, completedDailyGoals: 0, totalHours: 40, workLogs: 5, auditRuns: 1, assessmentResponses: 0, approvedExpenseTotal: 0, pendingExpenseTotal: 0 },
    kpis: { completionRate: 70, dailyGoalCompletionRate: 0, averageAssessmentScore: 0, averageProjectProgress: 50 },
    people: [],
  } as unknown as OperationsMonthlyReport;

  it('says whether the month is closed, and lists each person with their hours to one decimal', () => {
    const rows = monthlyReportCsvRows(
      { report, people: namePeople([person('u1', 2, 7.25)], members), departments: [], sites: [], improvementActions: 0 },
      t,
    );

    expect(rows).toContainEqual(['reportCsv.status', 'reportCsv.closedOn:2026-12-02']);
    expect(rows).toContainEqual(['reportCsv.taskCompletionRate', '70%']);
    expect(rows).toContainEqual(['Saran Tuya', 2, 2, '7.3', 1, 0, 0, 0, 0]);
  });
});
