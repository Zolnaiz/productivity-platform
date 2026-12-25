/** Unit test for Header.tsx: Header search role visibility. */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Header from './Header';

const authState = vi.hoisted(() => ({
  user: {
    name: 'Employee User',
    roles: ['employee'],
  },
  logout: vi.fn(),
}));

vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => authState,
}));

vi.mock('../../services/operations.service', () => ({
  operationsService: {
    getProjects: vi.fn().mockResolvedValue([]),
    getTasks: vi.fn().mockResolvedValue([]),
    getAuditTemplates: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../../services/assessment.service', () => ({
  assessmentService: {
    getResponses: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../../services/finance.service', () => ({
  financeService: {
    getExpenses: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('../../services/fiveSLayout.service', () => ({
  fiveSLayoutService: {
    getPlans: vi.fn().mockResolvedValue([
      { id: 'plan-1', name: 'Plant', zones: [{ id: 'zone-5', code: 'A05', name: 'Tool room', ownerName: 'Bold Dorj' }] },
    ]),
  },
}));

vi.mock('../../services/people.service', () => ({
  peopleService: {
    getMembers: vi.fn().mockResolvedValue([{ id: 'bold', firstName: 'Bold', lastName: 'Dorj', position: 'Fitter' }]),
  },
}));

vi.mock('../../services/notification.service', () => ({
  notificationService: { unreadCount: vi.fn().mockResolvedValue({ unread: 0 }), onRead: () => () => undefined },
}));

// The header now carries the theme and language switches, so it needs the
// theme context the way the application gives it.
import { ThemeProvider } from '../../contexts/ThemeContext';
import { financeService } from '../../services/finance.service';
import { operationsService } from '../../services/operations.service';

const renderHeader = () =>
  render(
    <ThemeProvider>
      <MemoryRouter>
        <Header onMenuClick={vi.fn()} />
      </MemoryRouter>
    </ThemeProvider>,
  );

describe('Header search role visibility', () => {
  beforeEach(() => {
    authState.user = {
      name: 'Employee User',
      roles: ['employee'],
    };
    authState.logout.mockReset();
  });

  it('does not expose admin pages in search for non-admin users', async () => {
    renderHeader();

    await userEvent.type(screen.getByRole('combobox'), 'Admin');

    await waitFor(() => expect(screen.getByText('Nothing matches that.')).toBeTruthy());
    expect(screen.queryByText('Workspace control centre')).toBeNull();
  });

  it('exposes admin pages in search for admin users', async () => {
    authState.user = {
      name: 'Admin User',
      roles: ['admin'],
    };
    renderHeader();

    await userEvent.type(screen.getByRole('combobox'), 'Admin');

    await waitFor(() => expect(screen.getByText('Workspace control centre')).toBeTruthy());
  });
});

describe('Header search for somebody refused one of its lists', () => {
  it('offers only the pages their menu does', async () => {
    authState.user = { name: 'Viewer', roles: ['viewer'] };
    renderHeader();

    await userEvent.type(screen.getByRole('combobox'), 'expense');
    const names = (await screen.findAllByRole('option')).map((option) => option.textContent ?? '');

    expect(names.some((name) => name.startsWith('PageReports'))).toBe(true);
    expect(names.some((name) => name.startsWith('PageExpenses'))).toBe(false);
  });

  it('still finds a task when expenses are not theirs to read', async () => {
    const { operationsService } = await import('../../services/operations.service');
    const { financeService } = await import('../../services/finance.service');
    vi.mocked(operationsService.getTasks).mockResolvedValueOnce([
      { id: 't1', title: 'Grease the conveyor', status: 'todo', priority: 'medium' },
    ] as never);
    vi.mocked(financeService.getExpenses).mockRejectedValueOnce({ response: { status: 403 } });
    authState.user = { name: 'Viewer', roles: ['viewer'] };
    renderHeader();

    await userEvent.type(screen.getByRole('combobox'), 'conveyor');

    expect(await screen.findByText('Grease the conveyor')).toBeTruthy();
  });
});

describe('Header search in Mongolian', () => {
  it('finds a page by its Mongolian name', async () => {
    // The page list was English, so searching in the interface's own
    // language found nothing at all.
    const { default: i18n } = await import('../../i18n');
    await i18n.changeLanguage('mn');
    authState.user = { name: 'Employee User', roles: ['employee'] };
    renderHeader();

    await userEvent.type(screen.getByRole('combobox'), 'Хагас жил');

    await waitFor(() => expect(screen.getByText('Хагас жил, жилийн тайлан')).toBeTruthy());
    await i18n.changeLanguage('en');
  });
});

describe('search as a command palette', () => {
  beforeEach(() => {
    authState.user = { name: 'Employee User', roles: ['employee'] };
  });

  it('is reached with Ctrl+K from anywhere on the page', async () => {
    renderHeader();

    await userEvent.keyboard('{Control>}k{/Control}');

    expect(document.activeElement).toBe(screen.getByRole('combobox'));
  });

  it('offers the everyday actions before anything is typed, and moves through them with the arrows', async () => {
    renderHeader();
    await userEvent.click(screen.getByRole('combobox'));

    const options = screen.getAllByRole('option');
    expect(options[0].textContent).toContain('Add a task');
    expect(options[0].getAttribute('aria-selected')).toBe('true');

    await userEvent.keyboard('{ArrowDown}');
    expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');
    expect(screen.getAllByRole('option')[1].textContent).toContain('Write up my day');
  });
});

describe('search over the records', () => {
  beforeEach(() => {
    authState.user = { name: 'Employee User', roles: ['employee'] };
    vi.mocked(operationsService.getTasks).mockClear();
  });

  it('reads the lists only once somebody opens the search', async () => {
    renderHeader();
    expect(operationsService.getTasks).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.type(screen.getByRole('combobox'), 'x');
    expect(operationsService.getTasks).toHaveBeenCalledTimes(1);
  });

  it('finds an area by its code and a person by name', async () => {
    renderHeader();
    await userEvent.type(screen.getByRole('combobox'), 'A05');
    expect(await screen.findByText('A05 · Tool room')).toBeTruthy();

    await userEvent.clear(screen.getByRole('combobox'));
    await userEvent.type(screen.getByRole('combobox'), 'fitter');
    expect(await screen.findByText('Bold Dorj')).toBeTruthy();
  });

  it('still finds the rest when one list is refused to this person', async () => {
    vi.mocked(financeService.getExpenses).mockRejectedValueOnce({ response: { status: 403 } });
    renderHeader();
    await userEvent.type(screen.getByRole('combobox'), 'tool room');
    expect(await screen.findByText('A05 · Tool room')).toBeTruthy();
  });
});
