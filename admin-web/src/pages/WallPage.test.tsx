/**
 * Unit test for WallPage.tsx: the figures across the room, settling a task and recording or clearing a blocker from
 * the screen itself. The rules behind them are components/huddle/wall.test.ts.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localDay } from '../utils/localDay';
import WallPage from './WallPage';

const mocks = vi.hoisted(() => ({
  permissions: new Set<string>(),
  updateTask: vi.fn(),
  list: vi.fn(),
  add: vi.fn(),
  clear: vi.fn(),
  huddle: { value: null as unknown },
  load: vi.fn(),
}));

vi.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ hasPermission: (permission: string) => mocks.permissions.has(permission) }) }));
vi.mock('../services/operations.service', () => ({ operationsService: { updateTask: mocks.updateTask } }));
vi.mock('../services/blockers.service', async (original) => ({
  ...(await original<typeof import('../services/blockers.service')>()),
  blockersService: { list: mocks.list, add: mocks.add, clear: mocks.clear },
}));
vi.mock('../components/huddle/useHuddle', () => ({ useHuddle: () => mocks.huddle.value }));

const today = localDay();
const guard = { id: 't1', title: 'Fix the guard', status: 'todo', dueDate: today };
const labels = { id: 't2', title: 'Order labels', status: 'todo', dueDate: '2020-01-01', assigneeId: 'u1' };
const blocker = { id: 'b1', kind: 'material', place: 'Line 2', createdAt: today };

const open = async () => {
  render(
    <MemoryRouter>
      <WallPage />
    </MemoryRouter>,
  );
  await screen.findByRole('button', { name: 'Cleared: Line 2' });
};

describe('WallPage', () => {
  beforeEach(() => {
    mocks.permissions = new Set(['tasks:create', 'checkins:team']);
    mocks.updateTask.mockReset().mockResolvedValue({});
    mocks.list.mockReset().mockResolvedValue([blocker]);
    mocks.add.mockReset().mockResolvedValue([blocker, { ...blocker, id: 'b2', kind: 'people', place: 'Dock' }]);
    mocks.clear.mockReset().mockResolvedValue([]);
    mocks.huddle.value = {
      figures: { late: [labels], belowStandard: [{}], dueToday: [guard] },
      tasks: [guard, labels],
      plans: [{ zones: [{ id: 'z1', name: 'Storage', lastAuditScore: 61 }, { id: 'z2', name: 'Dock', lastAuditScore: 92 }] }],
      members: [
        { id: 'u1', firstName: 'Bold', lastName: 'T', role: 'user', isActive: true },
        { id: 'u2', firstName: 'Saraa', lastName: 'B', role: 'user', isActive: true },
      ],
      departments: [],
      people: null,
      today,
      readAt: null,
      known: new Set(['tasks', 'plans']),
      stale: false,
      load: mocks.load,
    };
  });

  it('shows the three figures, the areas and the way back', async () => {
    await open();
    expect(screen.getByTestId('wall-late').textContent).toContain('Late tasks1with 1 person');
    expect(screen.getByTestId('wall-below').textContent).toContain('1of 2 areas');
    expect(within(screen.getByRole('list', { name: 'Area scores, worst first' })).getAllByRole('listitem')[0].textContent).toContain('Storage61');
    expect(screen.getByRole('link', { name: 'Close' }).getAttribute('href')).toBe('/huddle');
  });

  it('says nothing is known, not that all is well, while the server does not answer', async () => {
    mocks.list.mockRejectedValue(new Error('offline'));
    mocks.huddle.value = { ...(mocks.huddle.value as object), figures: { late: [], belowStandard: [], dueToday: [] }, tasks: [], plans: [], known: new Set(), stale: true };
    render(
      <MemoryRouter>
        <WallPage />
      </MemoryRouter>,
    );
    expect((await screen.findByRole('alert')).textContent).toContain('could not be read');
    expect(screen.getByTestId('wall-late').textContent).toBe('Late tasks–');
    expect(screen.queryByText('Nothing recorded.')).toBeNull();
    expect(screen.getByTestId('wall-decisions').querySelector('ol')?.previousElementSibling?.tagName).toBe('H2');
  });

  it('gives a task to somebody on its own line, says so, and takes it off the list', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Assign: Fix the guard' }));
    fireEvent.change(screen.getByLabelText('Who takes it: Fix the guard'), { target: { value: 'u2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('t1', { assigneeId: 'u2' }));
    expect((await screen.findByRole('status')).textContent).toContain('now has “Fix the guard”');
    expect(screen.queryByRole('button', { name: 'Assign: Fix the guard' })).toBeNull();
    expect(mocks.load).toHaveBeenCalled();
  });

  it('keeps the line open and says why when a day is not saved', async () => {
    mocks.updateTask.mockRejectedValue(new Error('offline'));
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Set a date: Order labels' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.getByRole('status')).not.toHaveProperty('textContent', ''));
    expect(screen.getByLabelText('New due date: Order labels')).toBeTruthy();
  });

  it('only reads the list to somebody who may not change tasks', async () => {
    mocks.permissions = new Set(['checkins:team']);
    await open();
    expect(screen.getByText('Fix the guard')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Assign/ })).toBeNull();
  });

  it('records what stands in the way and clears it', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Add a blocker' }));
    fireEvent.change(screen.getByLabelText('What is in the way'), { target: { value: 'people' } });
    fireEvent.change(screen.getByLabelText('Where, or what'), { target: { value: ' Dock ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.add).toHaveBeenCalledWith({ kind: 'people', place: 'Dock' }));

    fireEvent.click(await screen.findByRole('button', { name: 'Cleared: Line 2' }));
    expect(await screen.findByText('Nothing recorded.')).toBeTruthy();
  });
});
