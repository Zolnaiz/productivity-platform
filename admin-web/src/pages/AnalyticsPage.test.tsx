/** Unit test for AnalyticsPage.tsx: the headline figures, the empty states and the per-department scores. */
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '../contexts/ThemeContext';
import AnalyticsPage from './AnalyticsPage';

const mocks = vi.hoisted(() => ({
  getSummary: vi.fn(),
  getProjects: vi.fn(),
  getTasks: vi.fn(),
  getResponses: vi.fn(),
  getDepartments: vi.fn(),
}));

vi.mock('../services/operations.service', () => ({
  operationsService: { getSummary: mocks.getSummary, getProjects: mocks.getProjects, getTasks: mocks.getTasks },
}));
vi.mock('../services/assessment.service', () => ({ assessmentService: { getResponses: mocks.getResponses } }));
vi.mock('../services/people.service', () => ({ peopleService: { getDepartments: mocks.getDepartments } }));

// The charts read the colour scheme from the theme.
const renderPage = () =>
  render(
    <ThemeProvider>
      <AnalyticsPage />
    </ThemeProvider>,
  );

const summary = {
  kpis: { taskCompletionRate: 40, averageProjectProgress: 55 },
  totals: { completedTasks: 2, tasks: 5, totalHours: 37.5 },
};

describe('AnalyticsPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.getSummary.mockResolvedValue(summary);
    mocks.getProjects.mockResolvedValue([]);
    mocks.getTasks.mockResolvedValue([]);
    mocks.getResponses.mockResolvedValue([]);
    mocks.getDepartments.mockResolvedValue([]);
  });

  it('shows the headline figures from the summary, and the average of the assessment scores', async () => {
    mocks.getProjects.mockResolvedValue([{ id: 'p1', name: 'Line 2 layout', progress: 55 }]);
    mocks.getResponses.mockResolvedValue([
      { id: 'r1', score: 80, department: 'Assembly' },
      { id: 'r2', score: 71, department: 'Assembly' },
    ]);

    renderPage();

    expect(await screen.findByText('40%')).toBeTruthy();
    expect(screen.getByText('2/5 tasks done')).toBeTruthy();
    expect(screen.getByText('1 projects tracked')).toBeTruthy();
    // (80 + 71) / 2 = 75.5, rounded the way people read a score.
    expect(screen.getByText('76%')).toBeTruthy();
    expect(screen.getByText('2 questionnaire responses')).toBeTruthy();
    expect(screen.getByText('37.5')).toBeTruthy();
  });

  it('says there is nothing to chart yet rather than drawing empty charts', async () => {
    renderPage();

    expect(await screen.findByText('No project data yet')).toBeTruthy();
    expect(screen.getByText('No task data yet')).toBeTruthy();
    expect(screen.getByText('No department analytics yet')).toBeTruthy();
  });

  it('scores each department from the responses recorded against its name only', async () => {
    mocks.getDepartments.mockResolvedValue([
      { id: 'd1', name: 'Assembly', focusArea: '5S' },
      { id: 'd2', name: 'Warehouse' },
    ]);
    mocks.getResponses.mockResolvedValue([
      { id: 'r1', score: 90, department: 'Assembly' },
      { id: 'r2', score: 60, department: 'Assembly' },
      { id: 'r3', score: 10, department: 'Somewhere else' },
    ]);

    renderPage();

    const assembly = (await screen.findByText('Assembly')).closest('tr') as HTMLElement;
    expect(within(assembly).getByText('2')).toBeTruthy();
    expect(within(assembly).getByText('75%')).toBeTruthy();
    expect(within(assembly).getByText('5S')).toBeTruthy();

    // No responses: a dash, not a score of zero nobody earned.
    const warehouse = screen.getByText('Warehouse').closest('tr') as HTMLElement;
    expect(within(warehouse).getByText('0')).toBeTruthy();
    expect(within(warehouse).getAllByText('-')).toHaveLength(2);
  });
});
