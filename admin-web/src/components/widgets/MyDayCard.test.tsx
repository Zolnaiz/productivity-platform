/** Unit test for MyDayCard.tsx: my day - ticking off, adding to and taking from my own list, and a check that is due. */
import { useCallback, useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FiveSLayoutPlan } from '../../types/fiveS.types';
import { WorkTask } from '../../types/operations.types';
import MyDayCard from './MyDayCard';
import type { ChangeHome, HomeDay, HomeFailures } from './useHomeDay';

const mocks = vi.hoisted(() => ({ updateTask: vi.fn(), createOwnTask: vi.fn(), removeOwnTask: vi.fn(), can: vi.fn() }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' }, hasPermission: mocks.can }) }));
vi.mock('../../services/operations.service', () => ({ operationsService: mocks }));

/** The card on the page's own state, as useHomeDay keeps it. */
const Page = ({ start, failed = new Set() }: { start: HomeDay; failed?: HomeFailures }) => {
  const [day, setDay] = useState(start);
  const change = useCallback<ChangeHome>((key, next) => setDay((current) => ({ ...current, [key]: next(current[key]!) })), []);
  return <MyDayCard day={day} failed={failed} change={change} />;
};

const renderCard = (tasks: WorkTask[], rest: HomeDay = {}) =>
  render(
    <MemoryRouter>
      <Page start={{ tasks, ...rest }} />
    </MemoryRouter>,
  );

const task = (id: string, title: string, fields: Partial<WorkTask> = {}): WorkTask => ({
  id,
  title,
  status: 'todo',
  priority: 'medium',
  assigneeId: 'u1',
  ...fields,
});
const lateTask = task('a', 'Clear the aisle', { dueDate: '2026-09-20', projectId: 'p1' });

describe('my day', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 8, 25, 9, 0));
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.can.mockReturnValue(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('puts my late work and my work due soon in front of me, in words, and opens a task from its title', () => {
    renderCard([lateTask, task('b', 'Label the racking', { dueDate: '2026-09-26' }), task('c', 'Audit the stores', { dueDate: '2026-09-28' })], {
      projects: [{ id: 'p1', name: 'Warehouse', status: 'active', priority: 'high', progress: 0 }],
    });

    const late = screen.getByTestId('my-day-late');
    expect(late.textContent).toContain('Late 1');
    expect(late.textContent).toContain('5 days late');
    expect(late.textContent).toContain('Warehouse');
    expect(within(late).getByRole('link').getAttribute('href')).toBe('/tasks/a');
    const upcoming = screen.getByTestId('my-day-upcoming').textContent;
    expect(upcoming).toContain('tomorrow');
    expect(upcoming).toContain('monday 28/9');
  });

  it('does not call the day clear when the areas to check could not be read', () => {
    render(
      <MemoryRouter>
        <Page start={{ tasks: [] }} failed={new Set(['plans'])} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('alert').textContent).toContain('could not be read');
    expect(screen.queryByTestId('my-day-clear')).toBeNull();
  });

  it('says so when nothing of mine is late or due', () => {
    renderCard([], { plans: [] });
    expect(screen.getByTestId('my-day-clear')).toBeTruthy();
  });

  it('ticks a task off where it stands', async () => {
    mocks.updateTask.mockResolvedValue({});
    renderCard([lateTask]);

    fireEvent.click(screen.getByRole('button', { name: /Clear the aisle/ }));

    expect(mocks.updateTask).toHaveBeenCalledWith('a', { status: 'done' });
    await waitFor(() => expect(screen.queryByText('Clear the aisle')).toBeNull());
  });

  it('puts it back when the server refuses', async () => {
    mocks.updateTask.mockRejectedValue(new Error('refused'));
    renderCard([lateTask]);

    fireEvent.click(screen.getByRole('button', { name: /Clear the aisle/ }));

    expect(await screen.findByText('Clear the aisle')).toBeTruthy();
  });

  it('adds a line to my own list under today, and takes it off again', async () => {
    mocks.createOwnTask.mockResolvedValue(task('own', 'Order gloves', { sourceType: 'self' }));
    mocks.removeOwnTask.mockResolvedValue({ id: 'own', deleted: true });
    renderCard([]);

    const box = screen.getByLabelText('Add a task for myself') as HTMLInputElement;
    fireEvent.change(box, { target: { value: '  Order gloves ' } });
    fireEvent.submit(screen.getByTestId('add-own-task'));

    await waitFor(() => expect(screen.getByTestId('my-day-today').textContent).toContain('Order gloves'));
    expect(mocks.createOwnTask).toHaveBeenCalledWith('Order gloves');
    expect(box.value).toBe('');

    fireEvent.click(screen.getByRole('button', { name: 'Take “Order gloves” off my list' }));
    expect(mocks.removeOwnTask).toHaveBeenCalledWith('own');
    await waitFor(() => expect(screen.queryByText('Order gloves')).toBeNull());
  });

  it('keeps what was typed when it could not be added, and offers no box to somebody who may not add', async () => {
    mocks.createOwnTask.mockRejectedValue(new Error('offline'));
    const { unmount } = renderCard([]);
    const box = screen.getByLabelText('Add a task for myself') as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'Order gloves' } });
    fireEvent.submit(screen.getByTestId('add-own-task'));
    await waitFor(() => expect(mocks.createOwnTask).toHaveBeenCalled());
    expect(box.value).toBe('Order gloves');
    unmount();

    mocks.can.mockReturnValue(false);
    renderCard([]);
    expect(screen.queryByLabelText('Add a task for myself')).toBeNull();
  });

  it('sends a due 5S check to its area instead of offering a tick', () => {
    const plans = [{ id: 'plan 1', zones: [{ id: 'z1', code: 'A05', name: 'Tool room', auditFrequency: 'daily' }] }] as FiveSLayoutPlan[];
    renderCard([task('due', 'Tier 1 5S audit due', { sourceId: 'due-z1-t1', dueDate: '2026-09-25' })], { plans });

    const today = screen.getByTestId('my-day-today');
    expect(today.textContent).toContain('A05 · Tool room');
    expect(within(today).queryByRole('button')).toBeNull();
    expect(within(today).getByRole('link', { name: 'Check A05 · Tool room' }).getAttribute('href')).toBe('/zone/plan%201/z1');
  });
});
