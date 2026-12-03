/** Unit test for TrashPanel.tsx: opening the trash, restoring, and a task held back for its project. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TrashPanel from './TrashPanel';

const trash = vi.hoisted(() => ({ trashAvailable: vi.fn(() => true), list: vi.fn(), restore: vi.fn() }));
vi.mock('../../services/trash.service', () => ({ trashService: trash }));

const items = [
  { kind: 'task', id: 't1', name: 'Drill', deletedAt: '2026-12-01T09:00:00Z', daysLeft: 28, projectId: 'p1', projectName: 'Racking', waitsForProject: true },
  { kind: 'project', id: 'p1', name: 'Racking', deletedAt: '2026-11-30T09:00:00Z', daysLeft: 27, projectId: null, projectName: null, waitsForProject: false },
];

describe('TrashPanel', () => {
  beforeEach(() => vi.clearAllMocks());

  it('reads the trash only when opened and restores the project', async () => {
    trash.list.mockResolvedValue(items);
    trash.restore.mockResolvedValue({ restored: true });
    const onRestored = vi.fn();
    render(<TrashPanel canRestoreProjects onRestored={onRestored} />);
    expect(trash.list).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Trash/ }));
    const rows = await screen.findAllByTestId('trash-item');
    expect(rows[0].textContent).toContain('Racking · deleted 2026-12-01 · 28 days left · restore the project first');
    expect((screen.getByRole('button', { name: 'Restore Drill' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Restore Racking' }));
    await waitFor(() => expect(onRestored).toHaveBeenCalled());
    expect(trash.restore).toHaveBeenCalledWith(items[1]);
  });

  it('does not offer a project back to somebody who may not delete projects', async () => {
    trash.list.mockResolvedValue([items[1]]);
    render(<TrashPanel canRestoreProjects={false} onRestored={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Trash/ }));
    expect(((await screen.findByRole('button', { name: 'Restore Racking' })) as HTMLButtonElement).disabled).toBe(true);
  });
});
