/** Unit test for dashboard-summary.ts: what the dashboard counts, for whom, and which work is "recent". */
import { DashboardRecords, dashboardFigures } from './dashboard-summary';

const at = (day: string) => new Date(`${day}T09:00:00Z`);

const records = (over: Partial<DashboardRecords> = {}): DashboardRecords =>
  ({
    projects: [],
    tasks: [],
    workLogs: [],
    timeEntries: [],
    auditRuns: [],
    assessmentResponses: [],
    expenses: [],
    ...over,
  }) as DashboardRecords;

describe('dashboardFigures', () => {
  it('lists the latest work first, not whatever order the database kept', () => {
    const tasks = ['2026-12-01', '2026-12-09', '2026-12-03', '2026-12-07', '2026-12-05', '2026-12-08'].map(
      (day, index) => ({ id: `t${index}`, createdAt: at(day), status: 'todo' }),
    );

    const figures = dashboardFigures(records({ tasks } as never), { id: 'm1', role: 'manager' });

    expect(figures.recent.tasks.map((task) => task.id)).toEqual(['t1', 't5', 't3', 't4', 't2']);
  });

  it('sends the latest audits: the page has a list for them and said none were recorded', () => {
    const auditRuns = ['2026-12-01', '2026-12-09', '2026-12-03'].map((day, index) => ({
      id: `a${index}`,
      score: 80,
      createdAt: at(day),
    }));

    const figures = dashboardFigures(records({ auditRuns } as never), { id: 'm1', role: 'manager' });

    expect(figures.recent.auditRuns.map((run) => run.id)).toEqual(['a1', 'a2', 'a0']);
  });

  it('gives a recent project the progress its tasks show, not the typed estimate', () => {
    const projects = [
      { id: 'finished', progress: 0, createdAt: at('2026-12-02') },
      { id: 'no-tasks', progress: 35, createdAt: at('2026-12-01') },
    ];
    const tasks = [
      { id: 't1', projectId: 'finished', status: 'done' },
      { id: 't2', projectId: 'finished', status: 'done' },
    ];

    const figures = dashboardFigures(records({ projects, tasks } as never), { id: 'm1', role: 'manager' });

    expect(figures.recent.projects.map((project) => [project.id, project.progress])).toEqual([
      ['finished', 100],
      ['no-tasks', 35],
    ]);
  });

  it('counts only an operator’s own work for them', () => {
    const tasks = [
      { id: 'mine', assigneeId: 'u1', status: 'done', createdAt: at('2026-12-01') },
      { id: 'theirs', assigneeId: 'u2', status: 'todo', createdAt: at('2026-12-02') },
    ];

    const figures = dashboardFigures(records({ tasks } as never), { id: 'u1', role: 'user' });

    expect(figures.totals.tasks).toBe(1);
    expect(figures.kpis.taskCompletionRate).toBe(100);
  });

  it('adds up only approved expenses and averages audit scores', () => {
    const expenses = [
      { amount: 100, status: 'approved' },
      { amount: 999, status: 'submitted' },
      { amount: 50, status: 'approved' },
    ];
    const auditRuns = [{ score: 80 }, { score: 91 }];

    const figures = dashboardFigures(records({ expenses, auditRuns } as never), { id: 'm1', role: 'manager' });

    expect(figures.totals.approvedExpenseTotal).toBe(150);
    expect(figures.kpis.averageAuditScore).toBe(86);
  });
});
