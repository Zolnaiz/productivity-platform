/**
 * Unit test for HuddlePage.tsx: the wall screen's wiring - what it reads, the department it narrows to, who may see
 * the check-ins and the Gemba panel, and the read every two minutes. The figures themselves are huddle.test.ts.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localDay } from '../components/progress/progressBoard';
import { HUDDLE_REFRESH_MS } from '../components/huddle/useHuddle';
import HuddlePage from './HuddlePage';

const mocks = vi.hoisted(() => ({
  permissions: new Set<string>(),
  getTasks: vi.fn(),
  getAuditRuns: vi.fn(),
  getPlans: vi.fn(),
  getIdeas: vi.fn(),
  getTeam: vi.fn(),
  getMembers: vi.fn(),
  getDepartments: vi.fn(),
}));

// One function for the life of the test, as AuthContext gives: the page reloads whenever hasPermission changes,
// so a new function on every render would reload it for ever.
const auth = vi.hoisted(() => ({ value: null as unknown }));
vi.mock('../contexts/AuthContext', () => {
  auth.value = { hasPermission: (permission: string) => mocks.permissions.has(permission) };
  return { useAuth: () => auth.value };
});
vi.mock('../services/operations.service', () => ({
  operationsService: { getTasks: mocks.getTasks, getAuditRuns: mocks.getAuditRuns },
}));
vi.mock('../services/fiveSLayout.service', () => ({ fiveSLayoutService: { getPlans: mocks.getPlans } }));
vi.mock('../services/idea.service', () => ({ ideaService: { getIdeas: mocks.getIdeas } }));
vi.mock('../services/checkin.service', async (original) => ({
  ...(await original<typeof import('../services/checkin.service')>()),
  checkinService: { getTeam: mocks.getTeam },
}));
vi.mock('../services/people.service', () => ({
  peopleService: { getMembers: mocks.getMembers, getDepartments: mocks.getDepartments },
}));
// Its own figures and services are GembaAdherence.test.tsx; here it only has to appear for the right people.
vi.mock('../components/huddle/GembaAdherence', () => ({ default: () => <section data-testid="gemba" /> }));

const today = localDay(new Date());

const members = [
  { id: 'u1', firstName: 'Saraa', lastName: 'B', email: 's@example.com', role: 'user', isActive: true, departmentId: 'd1' },
  { id: 'u2', firstName: 'Bold', lastName: 'T', email: 'b@example.com', role: 'user', isActive: true, departmentId: 'd2' },
];

// Due today and not started, so the first task is in both "today" and "at risk".
const tasks = [
  { id: 't1', title: 'Fix the conveyor guard', status: 'todo', dueDate: today, assigneeId: 'u1' },
  { id: 't2', title: 'Order labels', status: 'in_progress', dueDate: '2020-01-01', assigneeId: 'u2' },
  { id: 't3', title: 'Nobody took this', status: 'todo', dueDate: '2099-01-01' },
];

const open = () =>
  render(
    <MemoryRouter>
      <HuddlePage />
    </MemoryRouter>,
  );
const number = (testId: string) => screen.getByTestId(testId).textContent;

describe('HuddlePage', () => {
  beforeEach(() => {
    mocks.permissions = new Set();
    mocks.getTasks.mockReset().mockResolvedValue(tasks);
    mocks.getAuditRuns.mockReset().mockResolvedValue([]);
    mocks.getPlans.mockReset().mockResolvedValue([
      {
        zones: [
          { id: 'z1', code: 'A03', name: 'Storage', lastAuditScore: 61, departmentId: 'd1', redTags: [{ id: 'r1', status: 'open' }] },
          { id: 'z2', code: 'B01', name: 'Dock', lastAuditScore: 92, departmentId: 'd2' },
        ],
      },
    ]);
    mocks.getIdeas.mockReset().mockResolvedValue([{ id: 'i1', title: 'Colour-code the bins', status: 'submitted', authorId: 'u2' }]);
    mocks.getTeam.mockReset().mockResolvedValue([{ userId: 'u1', problems: 'Forklift battery dies by noon' }]);
    mocks.getMembers.mockReset().mockResolvedValue(members);
    mocks.getDepartments.mockReset().mockResolvedValue([
      { id: 'd1', name: 'Assembly' },
      { id: 'd2', name: 'Warehouse' },
    ]);
  });

  it('puts today, what is late, what nobody is on, and the 5S picture on one screen', async () => {
    open();

    expect(await screen.findAllByText('Fix the conveyor guard')).not.toHaveLength(0);
    expect(number('due-today')).toBe('1');
    expect(number('late')).toBe('1');
    expect(number('nobody')).toBe('1');
    expect(number('below-standard')).toBe('1');
    expect(number('open-tags')).toBe('1');
    // Late work carries who has it, so the huddle can ask them.
    const late = screen.getByText('Order labels').closest('li') as HTMLElement;
    expect(within(late).getByText(/Bold T/)).toBeTruthy();
    expect(screen.getByText('A03 - Storage')).toBeTruthy();
    expect(screen.getByText('Colour-code the bins')).toBeTruthy();
    expect(await screen.findByText(/read at \d\d:\d\d/)).toBeTruthy();
  });

  it('narrows to one department: its people, its areas, and no "nobody on it" for everybody else', async () => {
    open();
    await screen.findAllByText('Fix the conveyor guard');
    await screen.findByRole('option', { name: 'Assembly' });

    fireEvent.change(screen.getByLabelText('For'), { target: { value: 'd1' } });

    expect(number('due-today')).toBe('1');
    expect(number('late')).toBe('0');
    expect(number('nobody')).toBe('0');
    expect(number('below-standard')).toBe('1');
    expect(screen.queryByText('Colour-code the bins')).toBeNull();
  });

  it('reads the team check-ins and shows the Gemba panel only to the people allowed them', async () => {
    const { unmount } = open();
    await screen.findAllByText('Fix the conveyor guard');
    expect(mocks.getTeam).not.toHaveBeenCalled();
    expect(screen.queryByTestId('no-checkin')).toBeNull();
    expect(screen.queryByTestId('gemba')).toBeNull();
    unmount();

    mocks.permissions = new Set(['checkins:team', 'gemba:walk']);
    open();

    expect(await screen.findByText('Forklift battery dies by noon')).toBeTruthy();
    expect(screen.getByTestId('no-checkin').textContent).toContain('Bold T');
    expect(screen.getByTestId('gemba')).toBeTruthy();
  });

  it('runs the huddle on what it could read when one source fails', async () => {
    mocks.getIdeas.mockRejectedValue(new Error('offline'));
    mocks.getPlans.mockRejectedValue(new Error('offline'));

    open();

    expect(await screen.findAllByText('Fix the conveyor guard')).not.toHaveLength(0);
    expect(number('below-standard')).toBe('–');
    // The ideas were not read, so nobody can say that none was raised.
    expect(screen.queryByText('Nothing raised this week.')).toBeNull();
  });

  it('shows a dash for what was never read, and accuses nobody of a missing check-in', async () => {
    mocks.permissions = new Set(['checkins:team']);
    mocks.getTasks.mockRejectedValue(new Error('offline'));
    mocks.getTeam.mockRejectedValue(new Error('offline'));
    open();
    expect((await screen.findByRole('status')).textContent).toContain('could not be read');
    expect(number('late')).toBe('–');
    expect(number('below-standard')).toBe('1');
    expect(screen.queryByTestId('no-checkin')).toBeNull();
  });

  it('reads the figures again every two minutes, while the screen is on show', async () => {
    // The page's own timer, caught rather than waited for: the callback it runs is what matters.
    const timers: Array<{ run: () => void; every: number }> = [];
    const setInterval = vi.spyOn(window, 'setInterval').mockImplementation(((run: () => void, every: number) => {
      timers.push({ run, every });
      return timers.length;
    }) as never);
    open();
    await screen.findAllByText('Fix the conveyor guard');
    expect(mocks.getTasks).toHaveBeenCalledTimes(1);
    const refresh = timers.find((timer) => timer.every === HUDDLE_REFRESH_MS);
    expect(refresh).toBeTruthy();

    mocks.getTasks.mockResolvedValue([...tasks, { id: 't4', title: 'Added since', status: 'todo', dueDate: today }]);
    act(() => refresh!.run());

    expect(await screen.findAllByText('Added since')).not.toHaveLength(0);
    expect(mocks.getTasks).toHaveBeenCalledTimes(2);

    // A hidden tab leaves the screen alone.
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    act(() => refresh!.run());
    expect(mocks.getTasks).toHaveBeenCalledTimes(2);

    visibility.mockRestore();
    setInterval.mockRestore();
  });

  it('asks the browser for full screen, for the TV on the wall', async () => {
    const requestFullscreen = vi.fn().mockResolvedValue(undefined);
    open();
    await screen.findAllByText('Fix the conveyor guard');
    (screen.getByTestId('huddle') as HTMLElement & { requestFullscreen: unknown }).requestFullscreen = requestFullscreen;

    fireEvent.click(screen.getByRole('button', { name: 'Full screen' }));

    expect(requestFullscreen).toHaveBeenCalled();
  });

  it('opens the screen for the wall, for the same department, to whoever may run it', async () => {
    mocks.permissions = new Set(['checkins:team']);
    open();

    fireEvent.change(await screen.findByLabelText('For'), { target: { value: 'd1' } });

    expect(screen.getByRole('link', { name: 'Wall screen' }).getAttribute('href')).toBe('/huddle/wall?department=d1');
  });
});
