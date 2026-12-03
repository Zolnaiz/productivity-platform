/** Unit test for RoleHome.tsx: what the home page adds for an employee, a manager and the boss. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RoleHome from './RoleHome';

const org = vi.hoisted(() => ({
  map: vi.fn(),
  cards: vi.fn(),
  directives: vi.fn(),
  giveDirective: vi.fn(),
  acceptDirective: vi.fn(),
  linkProject: vi.fn(),
  directiveIndicators: vi.fn(),
  linkIndicator: vi.fn(),
  finishDirective: vi.fn(),
}));
const auth = vi.hoisted(() => ({ id: 'me', permissions: [] as string[] }));

vi.mock('../../services/org.service', () => ({ orgService: org }));
vi.mock('../../services/operations.service', () => ({
  operationsService: { getProjects: vi.fn().mockResolvedValue([{ id: 'p1', name: 'Late work drive', status: 'active' }]) },
}));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: auth.id }, hasPermission: (p: string) => auth.permissions.includes(p) }),
}));

const card = (userId: string, name: string, role = 'user') => ({
  userId, name, role, position: null, photoUrl: null, employeeNumber: null, department: null, team: null, isManager: false,
  xp: 0, level: 1, levelStartsAt: 0, nextLevelAt: 100, skills: [], projects: [], age: null, workload: null, feeling: null,
});
const directive = (status: string, extra: Record<string, unknown> = {}) => ({
  id: 'd1', title: 'Halve late work', description: '', dueDate: null, createdBy: 'boss', assigneeId: 'me', status,
  projectIds: [], progress: { projects: 0, total: 0, done: 0, percent: 0 }, late: false, projects: [], ...extra,
});
const renderHome = () => render(<MemoryRouter><RoleHome /></MemoryRouter>);

describe('RoleHome', () => {
  beforeEach(() => {
    Object.values(org).forEach((fn) => fn.mockReset());
    org.cards.mockResolvedValue([card('me', 'Me Myself'), card('boss', 'The Boss', 'organization_admin')]);
    org.directives.mockResolvedValue([]);
    org.directiveIndicators.mockResolvedValue([]);
  });

  it('an employee sees their own card and no directives', async () => {
    auth.permissions = [];
    renderHome();
    expect(await screen.findByRole('article', { name: 'Card of Me Myself' })).toBeTruthy();
    expect(screen.queryByText('Directives for me')).toBeNull();
    expect(org.directives).not.toHaveBeenCalled();
  });

  it('a manager accepts a directive given to them', async () => {
    auth.permissions = ['directives:read'];
    org.directives.mockResolvedValue([directive('sent')]);
    org.acceptDirective.mockResolvedValue(directive('accepted'));
    renderHome();
    fireEvent.click(await screen.findByRole('button', { name: 'Accept' }));
    await waitFor(() => expect(org.acceptDirective).toHaveBeenCalledWith('d1'));
    expect(await screen.findByRole('button', { name: 'Mark done' })).toBeTruthy();
  });

  it('a directive shows the KPIs it is measured by, and the manager who accepted it ties another', async () => {
    auth.permissions = ['directives:read'];
    const scrap = { id: 'k1', name: 'Scrap rate', unit: '%', targetValue: 2, latest: { period: '2026-12', value: 3.5 }, status: 'at_risk' };
    org.directives.mockResolvedValue([directive('accepted', { indicators: [scrap] })]);
    org.directiveIndicators.mockResolvedValue([
      { id: 'k1', name: 'Scrap rate', unit: '%' },
      { id: 'k2', name: 'On-time delivery', unit: '%' },
    ]);
    org.linkIndicator.mockResolvedValue(directive('accepted', { indicators: [scrap] }));
    renderHome();

    expect((await screen.findByTestId('directive-kpi')).textContent).toContain('Scrap rate: 3.5 % / 2 · at risk');
    const tie = await screen.findByRole('combobox', { name: 'Measure by a KPI' });
    // The one already tied is not offered again.
    expect(Array.from(tie.querySelectorAll('option')).map((option) => option.textContent)).toEqual(['Measure by a KPI', 'On-time delivery']);
    fireEvent.change(tie, { target: { value: 'k2' } });
    await waitFor(() => expect(org.linkIndicator).toHaveBeenCalledWith('d1', 'k2', true));
  });

  it('the boss sees the big picture and gives a directive to a manager', async () => {
    auth.id = 'boss';
    auth.permissions = ['directives:read', 'directives:create'];
    const cards = [card('boss', 'The Boss', 'organization_admin'), card('mgr', 'Mona Manager', 'manager')];
    org.map.mockResolvedValue({
      today: '2026-11-26', showAge: false, cards,
      tree: { counts: { people: 2, over: 1, busy: 0, late: 0 }, status: 'busy', branches: [{ id: 'hq', name: 'Head office', status: 'busy', counts: { people: 2, over: 1, busy: 0, late: 0 }, departments: [] }], unbranched: [], noDepartment: [], projectTeams: [] },
    });
    org.giveDirective.mockResolvedValue(directive('sent', { createdBy: 'boss', assigneeId: 'mgr' }));
    renderHome();
    expect(await screen.findByText('The big picture')).toBeTruthy();
    expect(screen.getByText(/Head office/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Goal'), { target: { value: 'Halve late work' } });
    fireEvent.change(screen.getByLabelText('To manager'), { target: { value: 'mgr' } });
    fireEvent.click(screen.getByRole('button', { name: 'Give a directive' }));
    await waitFor(() => expect(org.giveDirective).toHaveBeenCalledWith(expect.objectContaining({ title: 'Halve late work', assigneeId: 'mgr' })));
    expect(await screen.findByText(/to Mona Manager/)).toBeTruthy();
    auth.id = 'me';
  });
});
