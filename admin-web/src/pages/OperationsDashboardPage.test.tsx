/** Unit test for OperationsDashboardPage.tsx: who sees what on the home page, and the person's own order of it. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { completeLayout } from '../components/widgets/dashboardLayout';
import OperationsDashboardPage from './OperationsDashboardPage';

const mocks = vi.hoisted(() => ({
  user: { id: 'u1', name: 'Nomin Sukhbat', roles: ['user'] as string[] },
  getTasks: vi.fn(),
  team: vi.fn(),
  getMembers: vi.fn(),
  list: vi.fn(),
}));

// The role block and the reminders have their own tests; here they would only reach for a server.
vi.mock('../components/people/RoleHome', () => ({ default: () => null }));
vi.mock('../components/widgets/WeekReminder', () => ({ default: () => null }));
vi.mock('../components/widgets/SusReminder', () => ({ default: () => null }));

vi.mock('../services/operations.service', () => ({
  operationsService: {
    getTasks: mocks.getTasks,
    getProjects: async () => [],
    getWorkLogs: async () => [],
    getTimeEntries: async () => [],
  },
}));
vi.mock('../services/fiveSLayout.service', () => ({ fiveSLayoutService: { getPlans: async () => [] } }));
vi.mock('../services/checkin.service', () => ({ checkinService: { getMine: async () => null }, mondayOf: (day: string) => day }));
vi.mock('../services/workload.service', () => ({ workloadService: { team: mocks.team, suggestions: async () => [] } }));
vi.mock('../services/people.service', () => ({ peopleService: { getMembers: mocks.getMembers } }));
vi.mock('../services/requests.service', () => ({ requestsService: { list: mocks.list } }));
vi.mock('../services/idea.service', () => ({ ideaService: { getIdeas: async () => [] } }));
vi.mock('../services/finance.service', () => ({ financeService: { getExpenses: async () => [] } }));
vi.mock('../services/action.service', () => ({ actionService: { getActionItems: async () => [] } }));
vi.mock('../services/org.service', () => ({
  orgService: {
    cards: async () => [
      { userId: 'u1', department: { id: 'd1', name: 'Production' } },
      { userId: 'u2', department: { id: 'd1', name: 'Production' } },
      { userId: 'u3', department: null },
    ],
  },
}));

// The person's own widget order (M10): the page's default, unless a test says otherwise.
const layoutMocks = vi.hoisted(() => ({ mine: vi.fn(), save: vi.fn() }));
vi.mock('../services/dashboardLayout.service', () => ({ dashboardLayoutService: layoutMocks }));

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, hasPermission: () => true }) }));

const renderDashboard = () =>
  render(
    <MemoryRouter>
      <OperationsDashboardPage />
    </MemoryRouter>,
  );

describe('OperationsDashboardPage', () => {
  beforeEach(() => {
    mocks.user.roles = ['user'];
    mocks.getTasks.mockReset().mockResolvedValue([]);
    mocks.team.mockReset().mockResolvedValue([]);
    mocks.getMembers.mockReset().mockResolvedValue([]);
    mocks.list.mockReset().mockResolvedValue({ mine: [], toMe: [], waitingForMe: 0 });
    // The service always answers with every widget (dashboardLayout.ts completeLayout).
    layoutMocks.mine.mockReset().mockResolvedValue(completeLayout(null));
    layoutMocks.save.mockReset().mockImplementation(async (widgets: unknown) => widgets);
  });

  it('announces that it is loading while the work is being fetched', () => {
    mocks.getTasks.mockReturnValue(new Promise(() => undefined));
    renderDashboard();
    // Asserted through the status role rather than the spinner's copy, so the
    // contract is "the page announces it is loading", not one specific string.
    expect(screen.getByRole('status')).toBeTruthy();
  });

  it('says so when the work cannot be loaded', async () => {
    mocks.getTasks.mockRejectedValue(new Error('backend unavailable'));
    renderDashboard();
    expect(await screen.findByText('Could not load dashboard data.')).toBeTruthy();
  });

  it('gives an employee their work, their log and their week, and asks for nothing a manager reads', async () => {
    renderDashboard();

    expect(await screen.findByTestId('my-day')).toBeTruthy();
    expect(await screen.findByTestId('day-log')).toBeTruthy();
    expect(screen.getByTestId('my-week').textContent).toContain('0 / 40');
    expect(screen.queryByTestId('organization-figures')).toBeNull();
    expect(screen.queryByTestId('decisions')).toBeNull();
    expect(screen.getByRole('link', { name: 'Check an area' }).getAttribute('href')).toBe('/fives');
    expect(screen.getByText(/· Production$/)).toBeTruthy();
    expect([mocks.team, mocks.getMembers, mocks.list].map((mock) => mock.mock.calls.length)).toEqual([0, 0, 0]);
  });

  it('puts the figures, the decisions and the team’s load above a manager’s own work', async () => {
    mocks.user.roles = ['manager'];
    renderDashboard();

    await screen.findByTestId('my-day');
    await screen.findByTestId('team-load');
    const order = [...screen.getByTestId('dashboard-grid').querySelectorAll('[data-testid]')].map((element) => element.getAttribute('data-testid'));
    expect(order.filter((id) => ['organization-figures', 'decisions', 'team-load', 'my-day', 'day-log'].includes(id ?? ''))).toEqual([
      'organization-figures',
      'decisions',
      'team-load',
      'my-day',
      'day-log',
    ]);
    expect(screen.getByRole('link', { name: 'Open the morning meeting' }).getAttribute('href')).toBe('/huddle');
    expect(screen.getByText(/· Whole organization, 3 people$/)).toBeTruthy();
  });

  it('draws the widgets in the person’s order, leaves out hidden ones, and saves a new arrangement', async () => {
    layoutMocks.mine.mockResolvedValue(completeLayout([{ id: 'actionCenter', hidden: true }, { id: 'myDay' }]));

    renderDashboard();
    await screen.findByText('Arrange');
    // Hidden: the action center is not drawn.
    await waitFor(() => expect(screen.queryByText(/Action Center \(/)).toBeNull());

    fireEvent.click(screen.getByText('Arrange'));
    const list = await screen.findByTestId('dashboard-arrange');
    const box = within(list).getByLabelText('Action Center') as HTMLInputElement;
    await waitFor(() => expect(box.checked).toBe(false));
    fireEvent.click(box);
    fireEvent.click(within(list.closest('div')!.parentElement!).getByText('Save'));

    await waitFor(() => expect(layoutMocks.save).toHaveBeenCalled());
    const saved = layoutMocks.save.mock.calls[0][0] as Array<{ id: string; hidden: boolean }>;
    expect(saved[0]).toMatchObject({ id: 'actionCenter', hidden: false });
    expect(await screen.findByText(/Action Center \(0\)/)).toBeTruthy();
  });
});
