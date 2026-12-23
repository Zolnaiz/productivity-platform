/** The remarks under a task: read, written, and taken back by whoever may. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TaskComments from './TaskComments';

const mocks = vi.hoisted(() => ({ list: vi.fn(), add: vi.fn(), remove: vi.fn() }));
vi.mock('../../services/taskComments.service', () => ({ taskCommentsService: mocks }));

const comment = (id: string, authorId: string, text: string) => ({ id, taskId: 't1', authorId, text, createdAt: '2026-12-23T03:00:00.000Z' });
const show = (canRemoveAny = false) =>
  render(<TaskComments taskId="t1" currentUserId="me" canRemoveAny={canRemoveAny} nameOf={(id) => (id === 'me' ? 'Bat' : 'Saran')} />);

describe('TaskComments', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue([comment('c1', 'other', 'Parts come tomorrow.'), comment('c2', 'me', 'Thanks.')]);
  });

  it('shows who said what, and lets one take back only one’s own', async () => {
    mocks.remove.mockResolvedValue([comment('c1', 'other', 'Parts come tomorrow.')]);
    show();
    expect(await screen.findByText('Parts come tomorrow.')).toBeTruthy();
    expect(screen.getByText('Saran')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Thanks.')).toBeNull());
    expect(mocks.remove).toHaveBeenCalledWith('t1', 'c2');
  });

  it('lets a manager take back anybody’s', async () => {
    show(true);
    expect(await screen.findAllByRole('button', { name: 'Delete' })).toHaveLength(2);
  });

  it('sends a remark and empties the box, and keeps the words when it could not be sent', async () => {
    mocks.add.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([comment('c3', 'me', 'On my way')]);
    show();
    await screen.findByText('Thanks.');
    // Nothing to send, nothing to press.
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();

    const box = screen.getByLabelText('Comment', { selector: 'input' }) as HTMLInputElement;
    fireEvent.change(box, { target: { value: 'On my way' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(box.value).toBe('On my way');

    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('On my way')).toBeTruthy();
    expect(box.value).toBe('');
  });
});
