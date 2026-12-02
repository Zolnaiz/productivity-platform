/** Unit test for ProjectPlanPage.tsx: the plan of one project, its phases, steps and the order they are saved in. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectPlanPage from './ProjectPlanPage';

const plan = vi.hoisted(() => ({
  plan: vi.fn(),
  addPhase: vi.fn(),
  updatePhase: vi.fn(),
  removePhase: vi.fn(),
  reorder: vi.fn(),
  placeStep: vi.fn(),
  checklist: vi.fn(),
  addLine: vi.fn(),
  updateLine: vi.fn(),
  removeLine: vi.fn(),
}));
const auth = vi.hoisted(() => ({ permissions: ['projects:update', 'tasks:create'] as string[] }));

vi.mock('../services/projectPlan.service', () => ({ projectPlanService: plan }));
vi.mock('../services/operations.service', () => ({
  operationsService: { createTask: vi.fn(), updateProject: vi.fn() },
}));
vi.mock('../services/people.service', () => ({
  peopleService: { getMembers: vi.fn().mockResolvedValue([{ id: 'u1', firstName: 'Bold', lastName: 'B', isActive: true }]) },
}));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, hasPermission: (p: string) => auth.permissions.includes(p) }),
}));

const counts = (total: number, done: number) => ({ total, done, percent: total ? Math.round((done / total) * 100) : 0, overdue: 0, waiting: 0 });
const step = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  title: `Step ${id}`,
  status: 'todo',
  priority: 'medium',
  projectId: 'p1',
  waitingOn: null,
  checklist: { total: 0, done: 0 },
  ...extra,
});
const loaded = {
  project: { id: 'p1', name: 'Racking', requiresApproval: false, dueDate: null },
  today: '2026-11-26',
  phases: [
    { id: 'ph1', name: 'Design', position: 0, createdBy: 'u1' },
    { id: 'ph2', name: 'Build', position: 1, createdBy: 'u1' },
  ],
  steps: [
    step('a', { phaseId: 'ph1', position: 0, reporterId: 'u1' }),
    step('b', { phaseId: 'ph1', position: 1, dependsOnTaskId: 'a', waitingOn: 'a' }),
  ],
  progress: { ...counts(2, 0), waiting: 1, phases: [{ id: 'ph1', ...counts(2, 0), late: false }, { id: 'ph2', ...counts(0, 0), late: false }], unphased: counts(0, 0) },
};

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/projects/p1/plan']}>
      <Routes>
        <Route path="/projects/:id/plan" element={<ProjectPlanPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe('ProjectPlanPage', () => {
  beforeEach(() => {
    Object.values(plan).forEach((fn) => fn.mockReset());
    plan.plan.mockResolvedValue(loaded);
    plan.reorder.mockResolvedValue(loaded);
    plan.checklist.mockResolvedValue([]);
    auth.permissions = ['projects:update', 'tasks:create'];
  });

  it('shows phases in order with their steps, who added them, and what a step waits for', async () => {
    renderPage();
    expect(await screen.findByText('1. Design')).toBeTruthy();
    expect(screen.getByText('2. Build')).toBeTruthy();
    const design = screen.getByTestId('bucket-ph1');
    expect(within(design).getByText('Step a')).toBeTruthy();
    expect(within(design).getByText(/waits for: Step a/)).toBeTruthy();
    await waitFor(() => expect(within(design).getAllByText(/added by Bold B/).length).toBeGreaterThan(0));
  });

  it('a step moved down sends the whole order', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Move Step a down' }));
    await waitFor(() =>
      expect(plan.reorder).toHaveBeenCalledWith('p1', {
        phaseIds: ['ph1', 'ph2'],
        steps: { ph1: ['b', 'a'], ph2: [], none: [] },
      }),
    );
  });

  it('dropping a step on another phase moves it there', async () => {
    renderPage();
    const stepRow = await screen.findByTestId('step-a');
    fireEvent.dragStart(stepRow, { dataTransfer: { setData: vi.fn(), getData: () => 'a' } });
    fireEvent.drop(screen.getByTestId('bucket-ph2'), { dataTransfer: { getData: () => 'a' } });
    await waitFor(() =>
      expect(plan.reorder).toHaveBeenCalledWith('p1', expect.objectContaining({ steps: { ph1: ['b'], ph2: ['a'], none: [] } })),
    );
  });

  it('asks before removing a phase', async () => {
    plan.removePhase.mockResolvedValue(loaded);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Remove phase Design' }));
    expect(plan.removePhase).not.toHaveBeenCalled();
    expect(screen.getByText(/Its steps stay in the project/)).toBeTruthy();
  });

  it('without projects:update the plan is read-only', async () => {
    auth.permissions = [];
    renderPage();
    expect(await screen.findByText('1. Design')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Move Step a/ })).toBeNull();
    expect(screen.queryByText('Add phase')).toBeNull();
  });
});
