/** Unit tests for MonthWatch.tsx: what the month points at, and the check-in reminder. */
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import MonthWatch from './MonthWatch';
import type { WatchItem } from './monthHead';

const remind = vi.hoisted(() => vi.fn());
vi.mock('../../services/checkin.service', () => ({ checkinService: { remind } }));

const items: WatchItem[] = [
  { kind: 'late', count: 22, before: 14, held: 9, names: ['Bat', 'Saran'] },
  { kind: 'checkins', week: '2026-12-21', count: 3, units: [{ name: 'Assembly', count: 2 }, { name: null, count: 1 }] },
];

describe('MonthWatch', () => {
  it('leads to the late work and sends one reminder', async () => {
    remind.mockResolvedValue({ week: '2026-12-21', reminded: 3 });
    render(<MonthWatch items={items} canRemind />, { wrapper: MemoryRouter });

    expect(screen.getByText('Late work rose from 14 to 22')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'See the work' }).getAttribute('href')).toBe('/tasks?show=late');
    expect(screen.getByText('Assembly 2, No department 1')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Remind' }));
    expect((await screen.findByRole('status')).textContent).toContain('Reminded 3 people');
    expect(remind).toHaveBeenCalledWith('2026-12-21');
    expect((screen.getByRole('button', { name: 'Remind' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('offers no reminder to somebody who may not send one', () => {
    render(<MonthWatch items={items} canRemind={false} />, { wrapper: MemoryRouter });
    expect(screen.queryByRole('button')).toBeNull();
  });
});
