/**
 * An open task: the one next step it offers, what may be changed by whom, and what is handed back to the page. The
 * receipts, checklist, pictures, documents and comments are their own components, stubbed here.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { FiveSLayoutPlan } from '../../types/fiveS.types';
import { WorkTask } from '../../types/operations.types';
import { TeamUser } from '../../types/people.types';
import TaskDetails from './TaskDetails';

vi.mock('../notifications/TaskReceipts', () => ({ default: () => <div data-testid="receipts" /> }));
vi.mock('../projects/TaskChecklist', () => ({ default: ({ title }: { title?: string }) => <div data-testid="checklist">{title}</div> }));
vi.mock('../common/PhotoEvidence', () => ({
  default: ({ ownerType, ownerId }: { ownerType: string; ownerId: string }) => <div data-testid="photos">{`${ownerType}/${ownerId}`}</div>,
}));
vi.mock('../deliverables/TaskDeliverables', () => ({
  default: ({ canSubmit }: { canSubmit: boolean }) => <div data-testid="documents">{canSubmit ? 'submits here' : 'goes with the task'}</div>,
}));
vi.mock('./TaskComments', () => ({ default: () => <div data-testid="comments" /> }));

const members = [
  { id: 'u2', firstName: 'Saran', lastName: 'Tuya', isActive: true },
  { id: 'u3', firstName: 'Bat', lastName: 'Erdene', isActive: true },
] as TeamUser[];
const plans = [{ id: 'plan', zones: [{ id: 'z5', code: 'A05', name: 'Tool room' }] }] as unknown as FiveSLayoutPlan[];

const setup = (fields: Partial<WorkTask> = {}, { canAssign = true, me = 'u1' } = {}) => {
  const handlers = { onMove: vi.fn(), onHandIn: vi.fn(), onAssign: vi.fn(), onDue: vi.fn(), onReviewStatus: vi.fn(), onDelete: vi.fn() };
  render(
    <MemoryRouter>
      <TaskDetails
        task={{ id: 't1', title: 'Fix the hoist', status: 'todo', priority: 'high', assigneeId: 'u2', ...fields } as WorkTask}
        today="2026-12-23"
        members={members}
        currentUserId={me}
        canAssign={canAssign}
        canDelete
        canReview={false}
        projectName="Line 2"
        priorityLabel="High"
        plans={plans}
        {...handlers}
      />
    </MemoryRouter>,
  );
  return handlers;
};
const button = (name: string) => screen.queryByRole('button', { name });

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

  it('saves a due day once it is a whole date, and an emptied one only on leaving the field', () => {
    const { onDue } = setup({ dueDate: '2026-12-24' });
    const due = screen.getByLabelText('When Fix the hoist is due');
    expect(screen.getByText('tomorrow')).toBeTruthy();

    // What a browser reports while the year is being typed.
    fireEvent.change(due, { target: { value: '0202-12-30' } });
    expect(onDue).not.toHaveBeenCalled();
    fireEvent.change(due, { target: { value: '2027-01-05' } });
    expect(onDue).toHaveBeenLastCalledWith('2027-01-05');

    fireEvent.change(due, { target: { value: '' } });
    expect(onDue).toHaveBeenCalledTimes(1);
    fireEvent.blur(due);
    expect(onDue).toHaveBeenLastCalledWith(null);
  });

  it('keeps the holder while their documents wait for review, and says why', () => {
    setup({ reviewStatus: 'submitted', status: 'review' });

    expect((screen.getByLabelText('Who Fix the hoist is for') as HTMLSelectElement).disabled).toBe(true);
    expect(screen.getByText(/waiting for review/)).toBeTruthy();
    // Approving the documents is what finishes it.
    expect(button('Mark as done')).toBeNull();
  });

  it('gives somebody who does not hand out work the names and dates to read, and no receipts', () => {
    setup({ dueDate: '2026-12-20' }, { canAssign: false });

    expect(screen.queryByLabelText('Who Fix the hoist is for')).toBeNull();
    expect(screen.queryByLabelText('When Fix the hoist is due')).toBeNull();
    expect(screen.queryByTestId('receipts')).toBeNull();
    expect(screen.getByText('Saran Tuya')).toBeTruthy();
    expect(screen.getByText('3 days late')).toBeTruthy();
    expect(screen.getByText('Line 2')).toBeTruthy();
    // Nor a next step on work that is not theirs.
    expect(button('Send for review')).toBeNull();
  });

  it('offers the one next step: send for review, then a manager marks it done', () => {
    const { onHandIn } = setup({ status: 'in_progress' }, { canAssign: false, me: 'u2' });
    fireEvent.click(button('Send for review')!);
    expect(onHandIn).toHaveBeenCalled();
    expect(screen.getByTestId('documents').textContent).toBe('goes with the task');
  });

  it('leaves work under review to whoever reviews it', () => {
    const { onMove } = setup({ status: 'review' });
    expect(button('Send for review')).toBeNull();
    fireEvent.click(button('Mark as done')!);
    expect(onMove).toHaveBeenCalledWith('done');
    // A document sent back is sent again from its own section.
    expect(screen.getByTestId('documents').textContent).toBe('submits here');
  });

  it('finishes a line of one’s own list without a review', () => {
    const { onMove } = setup({ sourceType: 'self' }, { canAssign: false, me: 'u2' });
    fireEvent.click(button('Mark as done')!);
    expect(onMove).toHaveBeenCalledWith('done');
  });

  it('sends a check that is due to the area, which is what finishes it', () => {
    setup({ sourceType: 'audit_run', sourceId: 'due-z5' });
    expect(screen.getByRole('link', { name: 'Check' }).getAttribute('href')).toBe('/zone/plan/z5');
    expect(button('Send for review')).toBeNull();
    expect(screen.queryByTestId('photos')).toBeNull();
  });

  it('shows a fix with its finding: where it came from, what to put right and the two pictures', () => {
    setup({
      sourceType: 'audit_run',
      sourceId: 'run-1',
      titleParams: { place: 'A05 - Tool room' },
      description: 'The audit scored 66%.',
      descriptionKey: 'raised.auditFollowUpBody',
      descriptionParams: { date: '2026-12-23', score: 66, standard: 85 },
    });
    expect(screen.getByRole('link', { name: 'Today’s check, 66%' }).getAttribute('href')).toBe('/zone/plan/z5');
    expect(screen.getByTestId('checklist').textContent).toBe('What to fix');
    expect(screen.getByTestId('photos').textContent).toBe('audit_run/run-1');
    // Said once: the origin carries the day and the score.
    expect(screen.queryByText(/The audit/)).toBeNull();
  });

  it('asks the page to delete the task', () => {
    const { onDelete } = setup();
    fireEvent.click(screen.getByLabelText('Delete Fix the hoist'));
    expect(onDelete).toHaveBeenCalled();
  });
});
