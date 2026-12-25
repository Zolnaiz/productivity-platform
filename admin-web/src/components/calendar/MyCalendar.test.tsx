/** Unit test for MyCalendar.tsx: my dated items by day, late ones marked, week or month; the month as a grid of days. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import MyCalendar, { calendarWeeks } from './MyCalendar';

const api = vi.hoisted(() => ({ get: vi.fn(), permissions: [] as string[] }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ hasPermission: (p: string) => api.permissions.includes(p) }) }));
vi.mock('../../services/people.service', () => ({
  peopleService: { getMembers: vi.fn().mockResolvedValue([{ id: 'bat', firstName: 'Bat', lastName: 'Dorj', email: 'bat@example.com' }]) },
}));
vi.mock('../../services/api', () => ({ get: api.get, isDemoMode: () => false }));
vi.mock('../../utils/localDay', () => ({ localDay: () => '2026-11-27' }));

describe('MyCalendar', () => {
  it('lists my items by day, marks the late one, and reads a month when asked', async () => {
    api.get.mockResolvedValue({
      items: [
        { id: 'task-1', kind: 'task', date: '2026-11-25', title: 'Weld frame', done: false, late: true, path: '/tasks' },
        { id: 'pin-1', kind: 'pin', date: '2026-11-28', title: 'Call the supplier', done: false, late: false, path: '/notes' },
      ],
    });
    render(<MemoryRouter><MyCalendar /></MemoryRouter>);
    expect(await screen.findByText('Weld frame')).toBeTruthy();
    expect(screen.getByText('late')).toBeTruthy();
    expect(screen.getByText('Pin')).toBeTruthy();
    expect(api.get).toHaveBeenCalledWith('/calendar/mine?from=2026-11-13&to=2026-12-04');
    fireEvent.click(screen.getByRole('radio', { name: 'Month' }));
    await waitFor(() => expect(api.get).toHaveBeenLastCalledWith('/calendar/mine?from=2026-11-13&to=2026-12-28'));
  });

  it('words a task the server raised from its key, not its stored title', async () => {
    api.get.mockResolvedValue({
      items: [
        { id: 'task-9', kind: 'task', date: '2026-11-28', title: 'stored text', titleKey: 'raised.auditFollowUp', titleParams: { place: 'A02' }, done: false, late: false, path: '/tasks' },
      ],
    });
    render(<MemoryRouter><MyCalendar /></MemoryRouter>);
    expect(await screen.findByText('5S follow-up: A02')).toBeTruthy();
    expect(screen.queryByText('stored text')).toBeNull();
  });

  it('shows work I gave out and my goals for the day under their own names', async () => {
    api.get.mockResolvedValue({
      items: [
        { id: 'assigned-1', kind: 'assigned', date: '2026-11-28', title: 'Check the press', done: false, late: false, path: '/tasks', assigneeId: 'bat' },
        { id: 'daily-1', kind: 'daily', date: '2026-11-28', title: 'Walk the line', done: true, late: false, path: '/goals' },
      ],
    });
    render(<MemoryRouter><MyCalendar /></MemoryRouter>);
    expect(await screen.findByText('Check the press')).toBeTruthy();
    expect(screen.getByText('Given to others')).toBeTruthy();
    expect(screen.getByText("Day's goal")).toBeTruthy();
    // Whom the work went to is named beside it.
    expect(await screen.findByText(/→ .*Bat/)).toBeTruthy();
  });

  it('the month is a grid of days, each saying how many things fall on it; a planner adds work on a day', async () => {
    api.permissions = ['tasks:create'];
    api.get.mockResolvedValue({
      items: [
        { id: 'task-1', kind: 'task', date: '2026-11-25', title: 'Weld frame', done: false, late: true, path: '/tasks' },
        { id: 'task-2', kind: 'task', date: '2026-12-02', title: 'Paint', done: false, late: false, path: '/tasks' },
        { id: 'pin-1', kind: 'pin', date: '2026-12-02', title: 'Call', done: false, late: false, path: '/notes' },
      ],
    });
    render(<MemoryRouter><MyCalendar /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('radio', { name: 'Month' }));

    const grid = await screen.findByTestId('month-grid');
    await waitFor(() => expect(screen.getByTestId('count-2026-12-02').textContent).toBe('2 items'));
    expect(screen.getByTestId('count-2026-11-25').textContent).toBe('1 item');
    // A day ahead opens the new-task form due that day; a past day is only looked at.
    expect(screen.getByRole('gridcell', { name: 'Add a task due 2026-12-02' }).getAttribute('href')).toBe('/tasks?due=2026-12-02');
    expect(grid.querySelector('a[href="/tasks?due=2026-11-25"]')).toBeNull();
    api.permissions = [];
  });

  it('offers no adding to somebody who may not give out work', async () => {
    api.get.mockResolvedValue({ items: [{ id: 'task-2', kind: 'task', date: '2026-12-02', title: 'Paint', done: false, late: false, path: '/tasks' }] });
    render(<MemoryRouter><MyCalendar /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('radio', { name: 'Month' }));
    await screen.findByTestId('count-2026-12-02');
    expect(screen.queryAllByRole('link', { name: /Add a task due/ })).toHaveLength(0);
  });

  it('lays the days out in whole weeks, Monday to Sunday', () => {
    const weeks = calendarWeeks('2026-11-27', '2026-12-28');
    expect(weeks[0][0]).toBe('2026-11-23');
    expect(weeks.at(-1)?.at(-1)).toBe('2027-01-03');
    expect(weeks.every((week) => week.length === 7)).toBe(true);
  });

  it('says so when it cannot be read, rather than that nothing is planned', async () => {
    api.get.mockRejectedValue(new Error('offline'));
    render(<MemoryRouter><MyCalendar /></MemoryRouter>);
    expect((await screen.findByRole('alert')).textContent).toBeTruthy();
    expect(screen.getByTestId('my-calendar').children).toHaveLength(1);
  });
});
