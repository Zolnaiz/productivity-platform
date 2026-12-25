/** Unit test for LeavePanel.tsx: one person's leave, recorded and removed (M12). */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('says so when the leave cannot be read, rather than that there is none', async () => {
    leave.list.mockRejectedValue(new Error('offline'));
    render(<LeavePanel canRecord />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByTestId('leave-list').children).toHaveLength(1);
  });

  it('drops a slow answer about the person shown before', async () => {
    let answerFirst: (rows: unknown[]) => void = () => undefined;
    leave.list.mockImplementation(({ userId }: { userId: string }) =>
      userId === 'u2' ? new Promise((resolve) => { answerFirst = resolve; }) : Promise.resolve([{ ...entry, id: 'l3', kind: 'training' }]),
    );
    const { rerender } = render(<LeavePanel userId="u2" canRecord={false} />);
    rerender(<LeavePanel userId="u3" canRecord={false} />);
    await screen.findByText('Training');
    await act(async () => answerFirst([entry]));
    expect(screen.queryByText('Away')).toBeNull();
  });
});
