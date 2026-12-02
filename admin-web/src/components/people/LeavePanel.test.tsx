/** Unit test for LeavePanel.tsx: one person's leave, recorded and removed (M12). */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LeavePanel from './LeavePanel';

const leave = vi.hoisted(() => ({ list: vi.fn(), create: vi.fn(), remove: vi.fn() }));
vi.mock('../../services/leave.service', () => ({ leaveService: leave }));

const entry = { id: 'l1', userId: 'u2', startsOn: '2026-12-01', endsOn: '2026-12-03', kind: 'away', note: '', createdBy: 'u2' };

describe('LeavePanel', () => {
  beforeEach(() => {
    leave.list.mockReset().mockResolvedValue([entry]);
    leave.create.mockReset().mockResolvedValue(entry);
    leave.remove.mockReset().mockResolvedValue(undefined);
  });

  it('shows somebody else’s leave as away, without a form for a viewer who may not record it', async () => {
    render(<LeavePanel userId="u2" canRecord={false} />);
    expect(await screen.findByText('Away')).toBeTruthy();
    expect(leave.list).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u2' }));
    expect(screen.queryByText('Record leave')).toBeNull();
    expect(screen.queryByText('Remove')).toBeNull();
  });

  it('records my own leave and removes an entry', async () => {
    render(<LeavePanel canRecord />);
    await screen.findByText('Away');
    fireEvent.change(screen.getByLabelText('Kind'), { target: { value: 'training' } });
    fireEvent.click(screen.getByText('Record leave'));
    await waitFor(() => expect(leave.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'training' })));
    expect(leave.create.mock.calls[0][0].userId).toBeUndefined();
    expect(await screen.findByText('Leave recorded.')).toBeTruthy();

    fireEvent.click(screen.getByText('Remove'));
    await waitFor(() => expect(leave.remove).toHaveBeenCalledWith('l1'));
  });
});
