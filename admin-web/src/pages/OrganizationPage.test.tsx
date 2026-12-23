/** Unit test for OrganizationPage.tsx and PersonCard.tsx: the city of buildings, a floor, a card, the sheet. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OrganizationPage from './OrganizationPage';

const org = vi.hoisted(() => ({
  map: vi.fn(),
  removeTeam: vi.fn(),
  movePerson: vi.fn(),
  updateProfile: vi.fn(),
  history: vi.fn(),
}));
const auth = vi.hoisted(() => ({ permissions: ['org:update', 'people:update'] as string[] }));

vi.mock('../services/org.service', () => ({ orgService: org }));
// Leave on a person's card has its own test (LeavePanel.test.tsx).
vi.mock('../services/leave.service', () => ({ leaveService: { list: async () => [], create: async () => ({}), remove: async () => undefined } }));
vi.mock('../services/workload.service', () => ({
  workloadService: { policy: vi.fn().mockResolvedValue({ mode: 'warn', maxOpen: 5, maxPercent: 120 }), setPolicy: vi.fn() },
}));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1' }, hasPermission: (p: string) => auth.permissions.includes(p) }),
}));

const place = (people: number, over = 0, status = 'calm') => ({ counts: { people, over, busy: 0, late: 0 }, status });
const card = (userId: string, name: string, extra: Record<string, unknown> = {}) => ({
  userId,
  name,
  position: 'Engineer',
  role: 'user',
  photoUrl: null,
  employeeNumber: 'E-1',
  department: { id: 'it', name: 'IT' },
  team: { id: 'web', name: 'Web' },
  isManager: false,
  xp: 120,
  level: 2,
  levelStartsAt: 100,
  nextLevelAt: 300,
  skills: [{ name: 'Welding', level: 4 }],
  projects: [],
  age: null,
  workload: { capacity: 20, hours: 18, open: 2, overdue: 1, pressure: { score: 4, percent: 90, level: 'busy', reasons: [] } },
  feeling: null,
  ...extra,
});
const loaded = {
  today: '2026-11-26',
  showAge: false,
  cards: [card('ann', 'Ann Bat'), card('bold', 'Bold Dorj', { team: null })],
  tree: {
    ...place(2, 1, 'strained'),
    branches: [
      {
        id: 'hq',
        name: 'Head office',
        ...place(2, 1, 'strained'),
        departments: [
          { id: 'it', name: 'IT', managerId: null, ...place(2, 1, 'strained'), teams: [{ id: 'web', name: 'Web', people: ['ann'], ...place(1) }], noTeam: ['bold'] },
        ],
      },
    ],
    unbranched: [],
    noDepartment: [],
    projectTeams: [{ projectId: 'p', name: 'Intranet', endsOn: '2026-12-31', people: ['ann'], ...place(1) }],
  },
};

const renderPage = (at = '/organization') => render(<MemoryRouter initialEntries={[at]}><OrganizationPage /></MemoryRouter>);

describe('OrganizationPage', () => {
  beforeEach(() => {
    Object.values(org).forEach((fn) => fn.mockReset());
    org.map.mockResolvedValue(loaded);
    // A person's history has its own test (AssignmentHistory.test.tsx); here it is empty.
    org.history.mockResolvedValue({ userId: '', changes: 0, periods: { position: [], department: [], team: [] } });
    auth.permissions = ['org:update', 'people:update'];
  });

  it('draws each branch as a building with its state, and opens it to its floors and rooms', async () => {
    renderPage();
    const building = await screen.findByTestId('building-hq');
    expect(building.getAttribute('aria-label')).toContain('strained');
    fireEvent.click(building);
    const floor = screen.getByTestId('floor-it');
    expect(within(floor).getByText(/Web/)).toBeTruthy();
    expect(within(floor).getByTestId('person-ann')).toBeTruthy();
    expect(within(floor).getByText('No team')).toBeTruthy();
  });

  it('opens the card a link names, as the header search does', async () => {
    renderPage('/organization?person=bold');
    expect(await screen.findByRole('article', { name: 'Card of Bold Dorj' })).toBeTruthy();
  });

  it('a person opens as a card with level, skills, workload against capacity and pressure', async () => {
    renderPage();
    fireEvent.click(await screen.findByTestId('building-hq'));
    fireEvent.click(within(screen.getByTestId('floor-it')).getByTestId('person-ann'));
    const badge = screen.getByRole('article', { name: 'Card of Ann Bat' });
    expect(within(badge).getByText('Lv 2')).toBeTruthy();
    expect(within(badge).getByText('Welding')).toBeTruthy();
    expect(within(badge).getByText('18 of 20 h')).toBeTruthy();
    expect(within(badge).getByRole('meter', { name: 'Work pressure 4 of 5' })).toBeTruthy();
  });

  it('removing a team asks first and says its people stay', async () => {
    renderPage();
    fireEvent.click(await screen.findByTestId('building-hq'));
    fireEvent.click(screen.getByRole('button', { name: 'Remove team Web' }));
    expect(org.removeTeam).not.toHaveBeenCalled();
    expect(screen.getByText(/Its people stay in their department/)).toBeTruthy();
  });

  it('the sheet lists the same people as rows, and project teams show apart', async () => {
    renderPage();
    expect(await screen.findByText(/Intranet/)).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: /Sheet/ }));
    const rows = screen.getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText('Head office')).toBeTruthy();
  });

  it('without org:update nothing can be reshaped', async () => {
    auth.permissions = [];
    renderPage();
    fireEvent.click(await screen.findByTestId('building-hq'));
    expect(screen.queryByRole('button', { name: /Remove team/ })).toBeNull();
    expect(screen.queryByText('Add branch')).toBeNull();
  });

  it('"what if": a drafted move recolours the map without saving, and is saved only on Apply', async () => {
    org.movePerson.mockResolvedValue(loaded);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'What if…' }));
    fireEvent.click(screen.getByTestId('building-hq'));
    fireEvent.click(within(screen.getByTestId('floor-it')).getByTestId('person-ann'));
    fireEvent.change(screen.getByLabelText('Team'), { target: { value: '' } });
    expect(org.movePerson).not.toHaveBeenCalled();
    expect(screen.getByText(/1 move\(s\) drafted/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(org.movePerson).toHaveBeenCalledWith('ann', { departmentId: 'it' }));
  });
});
