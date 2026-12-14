/**
 * The task details panel shows one task and hands each choice back to the
 * page; these tests check the choices and when the assignee is locked. The
 * receipts, checklist and documents are their own components, stubbed here.
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import TaskDetails from './TaskDetails';
import { WorkTask } from '../../types/operations.types';
import { TeamUser } from '../../types/people.types';

vi.mock('../notifications/TaskReceipts', () => ({ default: () => <div data-testid="receipts" /> }));
vi.mock('../projects/TaskChecklist', () => ({ default: () => <div data-testid="checklist" /> }));
vi.mock('../deliverables/TaskDeliverables', () => ({ default: () => <div data-testid="deliverables" /> }));

const members = [
  { id: 'u2', firstName: 'Saran', lastName: 'Tuya', isActive: true },
  { id: 'u3', firstName: 'Bat', lastName: 'Erdene', isActive: true },
] as TeamUser[];

const task = (overrides: Partial<WorkTask> = {}) =>
  ({ id: 't1', title: 'Fix the hoist', status: 'todo', priority: 'high', assigneeId: 'u2', ...overrides }) as WorkTask;

const setup = (overrides: Partial<WorkTask> = {}, canAssign = true) => {
  const handlers = { onMove: vi.fn(), onAssign: vi.fn(), onReviewStatus: vi.fn(), onDelete: vi.fn() };
  render(
    <TaskDetails
      task={task(overrides)}
      members={members}
      currentUserId="u1"
      canAssign={canAssign}
      canDelete
      canReview={false}
      projectName="Line 2"
      priorityLabel="High"
      dueLabel="-"
      {...handlers}
    />,
  );
  return handlers;
};

describe('TaskDetails', () => {
  it('reports a new status and a new holder, and null to take the work off them', () => {
    const { onMove, onAssign } = setup();

    fireEvent.change(screen.getByLabelText('Status for Fix the hoist'), { target: { value: 'done' } });
    fireEvent.change(screen.getByLabelText('Who Fix the hoist is for'), { target: { value: 'u3' } });
    fireEvent.change(screen.getByLabelText('Who Fix the hoist is for'), { target: { value: '' } });

    expect(onMove).toHaveBeenCalledWith('done');
    expect(onAssign).toHaveBeenNthCalledWith(1, 'u3');
    expect(onAssign).toHaveBeenNthCalledWith(2, null);
  });

  it('keeps the holder while their documents wait for review, and says why', () => {
    setup({ reviewStatus: 'submitted' });

    expect((screen.getByLabelText('Who Fix the hoist is for') as HTMLSelectElement).disabled).toBe(true);
    expect(screen.getByText(/waiting for review/)).toBeTruthy();
  });

  it('offers no assignee or receipts to somebody who does not give out work', () => {
    setup({}, false);

    expect(screen.queryByLabelText('Who Fix the hoist is for')).toBeNull();
    expect(screen.queryByTestId('receipts')).toBeNull();
    expect(screen.getByText('Line 2')).toBeTruthy();
  });

  it('asks the page to delete the task', () => {
    const { onDelete } = setup();
    fireEvent.click(screen.getByLabelText('Delete Fix the hoist'));
    expect(onDelete).toHaveBeenCalled();
  });
});
