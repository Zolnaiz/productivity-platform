/** Unit test for OperationsDashboardPage.tsx: OperationsDashboardPage. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import OperationsDashboardPage from './OperationsDashboardPage';

const serviceMocks = vi.hoisted(() => ({
  getSummary: vi.fn(),
  getActionItems: vi.fn(),
}));

// The role block has its own test (RoleHome.test.tsx); here it would only reach for a server.
vi.mock('../components/people/RoleHome', () => ({ default: () => null }));
// The reminders have their own tests and each asks a server whether to show; here they would only reach for one.
vi.mock('../components/widgets/WeekReminder', () => ({ default: () => null }));
vi.mock('../components/widgets/SusReminder', () => ({ default: () => null }));
vi.mock('../services/operations.service', () => ({
  operationsService: {
    getSummary: serviceMocks.getSummary,
    // The "my day" card at the top reads the signed-in person's tasks.
    getTasks: async () => [],
  },
}));

// The person's own widget order (M10): the page's default, unless a test says otherwise.
const layoutMocks = vi.hoisted(() => ({ mine: vi.fn(), save: vi.fn() }));
vi.mock('../services/dashboardLayout.service', () => ({ dashboardLayoutService: layoutMocks }));

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, hasPermission: () => false }) }));

vi.mock('../services/action.service', () => ({
  actionService: {
    getActionItems: serviceMocks.getActionItems,
  },
}));

const renderDashboard = () =>
  render(
    <MemoryRouter>
      <OperationsDashboardPage />
    </MemoryRouter>,
  );

describe('OperationsDashboardPage', () => {
  beforeEach(() => {
    serviceMocks.getSummary.mockReset();
    serviceMocks.getActionItems.mockReset();
    layoutMocks.mine.mockReset().mockResolvedValue([]);
    layoutMocks.save.mockReset().mockImplementation(async (widgets: unknown) => widgets);
  });

  it('shows a loading state while dashboard data is being fetched', () => {
    serviceMocks.getSummary.mockReturnValue(new Promise(() => undefined));
    serviceMocks.getActionItems.mockReturnValue(new Promise(() => undefined));

    renderDashboard();

    // Asserted through the status role rather than the spinner's copy, so the
    // contract is "the page announces it is loading", not one specific string.
    expect(screen.getByRole('status')).toBeTruthy();
  });

  it('shows an error state when dashboard data cannot be loaded', async () => {
    serviceMocks.getSummary.mockRejectedValue(new Error('backend unavailable'));
    serviceMocks.getActionItems.mockRejectedValue(new Error('backend unavailable'));

    renderDashboard();

    expect(await screen.findByText('Could not load dashboard data.')).toBeTruthy();
  });

  it('draws the widgets in the person’s order, leaves out hidden ones, and saves a new arrangement', async () => {
    serviceMocks.getSummary.mockResolvedValue(null);
    serviceMocks.getActionItems.mockResolvedValue([]);
    layoutMocks.mine.mockResolvedValue([
      { id: 'actionCenter', hidden: true },
      { id: 'myDay', hidden: false },
    ]);

    renderDashboard();
    await screen.findByText('Arrange');
    // Hidden: the action center is not drawn.
    await waitFor(() => expect(screen.queryByText(/Action Center \(/)).toBeNull());

    fireEvent.click(screen.getByText('Arrange'));
    const list = await screen.findByTestId('dashboard-arrange');
    const box = within(list).getByLabelText('Action Center') as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    fireEvent.click(screen.getByText('Save'));

    await waitFor(() => expect(layoutMocks.save).toHaveBeenCalled());
    const saved = layoutMocks.save.mock.calls[0][0] as Array<{ id: string; hidden: boolean }>;
    expect(saved[0]).toMatchObject({ id: 'actionCenter', hidden: false });
    expect(await screen.findByText(/Action Center \(0\)/)).toBeTruthy();
  });
});
