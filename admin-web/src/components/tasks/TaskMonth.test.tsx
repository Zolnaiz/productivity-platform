/** The board's work on a month: each task on its due day, and new work due on the day pressed. */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { WorkTask } from '../../types/operations.types';
import TaskMonth from './TaskMonth';

const task = (id: string, dueDate?: string, status = 'todo') => ({ id, title: `Task ${id}`, status, priority: 'medium', dueDate }) as WorkTask;
const show = (tasks: WorkTask[], onAdd?: (day: string) => void) =>
  render(
    <MemoryRouter>
      <TaskMonth tasks={tasks} today="2026-12-23" search="?who=u2" onAdd={onAdd} />
    </MemoryRouter>,
  );
const cell = (day: string) => within(screen.getByTestId(`day-${day}`));

describe('TaskMonth', () => {
  it('puts work on its day, open work before finished, and counts what has no day', () => {
    show([task('1', '2026-12-24', 'done'), task('2', '2026-12-24'), task('3')]);

    expect(cell('2026-12-24').getAllByRole('link').map((link) => link.textContent)).toEqual(['Task 2', 'Task 1']);
    expect(cell('2026-12-24').getByText('Task 2').getAttribute('href')).toBe('/tasks/2?who=u2');
    expect(screen.getByText('1 without a date')).toBeTruthy();
  });

  it('shows the rest of a full day when asked', () => {
    show(['1', '2', '3', '4', '5'].map((id) => task(id, '2026-12-24')));
    expect(cell('2026-12-24').getAllByRole('link')).toHaveLength(3);
    fireEvent.click(cell('2026-12-24').getByRole('button', { name: 'Show 2 more' }));
    expect(cell('2026-12-24').getAllByRole('link')).toHaveLength(5);
  });

  it('goes to the next month and back', () => {
    show([task('1', '2027-01-05')]);
    expect(screen.getByRole('heading').textContent).toBe('December 2026');
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(screen.getByRole('heading').textContent).toBe('January 2027');
    expect(cell('2027-01-05').getByText('Task 1')).toBeTruthy();
  });

  it('takes new work on today and later days only, from whoever may give it out', () => {
    const onAdd = vi.fn();
    const { unmount } = show([], onAdd);
    fireEvent.click(cell('2026-12-30').getByRole('button'));
    expect(onAdd).toHaveBeenCalledWith('2026-12-30');
    expect(cell('2026-12-22').queryByRole('button')).toBeNull();
    unmount();

    show([]);
    expect(cell('2026-12-30').queryByRole('button')).toBeNull();
  });
});
