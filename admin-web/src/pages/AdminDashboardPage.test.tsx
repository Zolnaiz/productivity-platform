/** Unit test for AdminDashboardPage.tsx: who holds which role, in the reader's words, and the latest log lines. */
import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminDashboardPage from './AdminDashboardPage';

const services = vi.hoisted(() => ({ getMembers: vi.fn(), getAuditLog: vi.fn() }));

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ hasPermission: () => true }) }));
vi.mock('../services/admin.service', () => ({
  adminService: {
    getWorkspaceProfile: vi.fn().mockResolvedValue({ name: 'MPO', industry: 'Production', contactEmail: 'info@mpo.mn' }),
    getAuditLog: services.getAuditLog,
  },
}));
vi.mock('../services/operations.service', () => ({
  operationsService: {
    getSummary: vi.fn().mockResolvedValue({
      totals: { tasks: 10, completedTasks: 4, auditRuns: 3 },
      kpis: { taskCompletionRate: 40, averageAuditScore: 80 },
    }),
  },
}));
vi.mock('../services/people.service', () => ({
  peopleService: { getMembers: services.getMembers, getDepartments: vi.fn().mockResolvedValue([]) },
}));

const people = (...roles: string[]) => roles.map((role, index) => ({ id: `u${index}`, role, isActive: true }));
const row = async (label: string) => within((await screen.findByText(label)).parentElement as HTMLElement);

describe('AdminDashboardPage', () => {
  beforeEach(() => {
    services.getMembers.mockResolvedValue(people('organization_admin', 'admin', 'manager', 'manager', 'user', 'user', 'user'));
    services.getAuditLog.mockResolvedValue([]);
  });

  it('counts everybody under the role they hold', async () => {
    render(<AdminDashboardPage />);

    expect((await row('Organization admin')).getByText('1')).toBeTruthy();
    expect((await row('Manager')).getByText('2')).toBeTruthy();
    expect((await row('Employee')).getByText('3')).toBeTruthy();
    // A role nobody holds is not a line reading 0.
    expect(screen.queryByText('Viewer')).toBeNull();
  });

  it('gives a log line its time as the clock on the wall', async () => {
    services.getAuditLog.mockResolvedValue([{ id: 'l1', action: 'Role changed', module: 'users', createdAt: '2026-12-23T04:07:19.219Z' }]);

    render(<AdminDashboardPage />);

    expect(await screen.findByText(/^users - 2026-12-23 \d{2}:07$/)).toBeTruthy();
  });

  it('still opens for an administrator who may not read the log', async () => {
    services.getAuditLog.mockRejectedValue(new Error('403'));

    render(<AdminDashboardPage />);

    expect(await screen.findByText('MPO')).toBeTruthy();
  });
});
