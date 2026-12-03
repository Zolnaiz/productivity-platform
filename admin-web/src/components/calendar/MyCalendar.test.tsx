/** Unit test for MyCalendar.tsx: my dated items by day, late ones marked, week or month. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import MyCalendar from './MyCalendar';

const api = vi.hoisted(() => ({ get: vi.fn() }));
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
});
