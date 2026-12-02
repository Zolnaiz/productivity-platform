/** Unit test for MoveSuggestions.tsx: one button moves a suggested task to the person with room. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import MoveSuggestions from './MoveSuggestions';

const mocks = vi.hoisted(() => ({ suggestions: vi.fn(), updateTask: vi.fn() }));
vi.mock('../../services/workload.service', () => ({ workloadService: { suggestions: mocks.suggestions } }));
vi.mock('../../services/operations.service', () => ({ operationsService: { updateTask: mocks.updateTask } }));

describe('MoveSuggestions', () => {
  it('gives the task to the suggested person and reads the list again', async () => {
    mocks.suggestions
      .mockResolvedValueOnce([{ taskId: 't1', title: 'Weld frame', dueDate: null, fromUserId: 'a', toUserId: 'b', hours: 12, fromPercent: 85, toPercent: 30 }])
      .mockResolvedValueOnce([]);
    mocks.updateTask.mockResolvedValue({});
    const moved = vi.fn();
    render(<MoveSuggestions nameOf={(id) => (id === 'a' ? 'Ann' : 'Bat')} onMoved={moved} />);
    expect(await screen.findByText('Weld frame')).toBeTruthy();
    expect(screen.getByText(/Ann → Bat: 85% and 30% after/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Give to Bat' }));
    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('t1', { assigneeId: 'b' }));
    await waitFor(() => expect(moved).toHaveBeenCalled());
    expect(screen.queryByText('Weld frame')).toBeNull();
  });
});
