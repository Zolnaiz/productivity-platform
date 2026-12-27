/** Unit test for DecisionList.tsx and TeamLoadCard.tsx: what waits for a manager, settled where it is listed. */
import { useCallback, useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApprovalRequest } from '../../services/requests.service';
import { Idea } from '../../types/idea.types';
import { WorkTask } from '../../types/operations.types';
import { TeamUser } from '../../types/people.types';
import DecisionList from './DecisionList';
import TeamLoadCard from './TeamLoadCard';
import type { ChangeHome, HomeDay, HomeFailures } from './useHomeDay';

const mocks = vi.hoisted(() => ({ approve: vi.fn(), returnRequest: vi.fn(), reviewIdea: vi.fn(), assign: vi.fn() }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, hasPermission: () => true }) }));
vi.mock('../../services/requests.service', () => ({ requestsService: mocks }));
vi.mock('../../services/idea.service', () => ({ ideaService: mocks }));

const member = (id: string, firstName: string) => ({ id, firstName, lastName: '', email: '', role: 'user', isActive: true }) as TeamUser;
const load = (userId: string, hours: number, overdue = 0) => ({ userId, hours, overdue, open: 1, inProgress: 0, percent: Math.round((hours / 40) * 100), level: 'free' as const, capacity: 40 });

const start: HomeDay = {
  tasks: [{ id: 't1', title: 'Digitise the logbook', status: 'todo', priority: 'medium' } as WorkTask],
  members: [member('a', 'Bold'), member('b', 'Saran')],
  team: [load('a', 39, 3), load('b', 1)],
  requests: [{ id: 'r1', type: 'skill', status: 'submitted', requesterId: 'b', subject: 'Forklift, level 3', reason: '', submittedAt: new Date().toISOString() } as ApprovalRequest],
  ideas: [{ id: 'i1', title: 'Raise the bench', authorId: 'a', status: 'submitted', benefit: 'Fewer sore backs' } as Idea],
  moves: [
    { taskId: 't8', title: 'x', dueDate: null, fromUserId: 'a', toUserId: 'b', hours: 3, fromPercent: 90, toPercent: 10 },
    { taskId: 't9', title: 'y', dueDate: null, fromUserId: 'a', toUserId: 'b', hours: 3, fromPercent: 80, toPercent: 20 },
  ],
};

const none: HomeFailures = new Set();

const Page = () => {
  const [day, setDay] = useState(start);
  const change = useCallback<ChangeHome>((key, next) => setDay((current) => ({ ...current, [key]: next(current[key]!) })), []);
  return (
    <MemoryRouter>
      <DecisionList day={day} failed={none} change={change} assign={mocks.assign} />
      <TeamLoadCard day={day} assign={mocks.assign} />
    </MemoryRouter>
  );
};

describe('decisions on the home page', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    render(<Page />);
  });

  it('gives work with nobody on it to the person with the most room, or to whoever is picked', async () => {
    mocks.assign.mockResolvedValue('given');
    const line = within(screen.getByTestId('decision-unassigned'));
    expect((line.getByRole('combobox') as HTMLSelectElement).value).toBe('b');
    expect(line.getAllByRole('option').map((option) => option.textContent)).toEqual(['Saran · 1 h', 'Bold · 39 h']);

    fireEvent.change(line.getByRole('combobox'), { target: { value: 'a' } });
    fireEvent.click(line.getByRole('button', { name: 'Assign' }));
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith('t1', 'a'));
  });

  it('says when the work was asked of another department instead of given', async () => {
    mocks.assign.mockResolvedValue('asked');
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    expect((await screen.findByRole('status')).textContent).toContain('another department');
  });

  it('approves a request, and returns one only with a reason', async () => {
    mocks.returnRequest.mockResolvedValue({});
    const line = within(screen.getByTestId('decision-request'));
    fireEvent.click(line.getByRole('button', { name: 'Return' }));
    expect((line.getByRole('button', { name: 'Return' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(line.getByLabelText('Why are you returning it?'), { target: { value: 'Pass the test first' } });
    fireEvent.click(line.getByRole('button', { name: 'Return' }));

    await waitFor(() => expect(screen.queryByTestId('decision-request')).toBeNull());
    expect(mocks.returnRequest).toHaveBeenCalledWith('r1', 'Pass the test first');
  });

  it('keeps a line, with the reason, when the server refuses', async () => {
    mocks.approve.mockRejectedValue({ response: { status: 403 } });
    const line = within(screen.getByTestId('decision-request'));
    fireEvent.click(line.getByRole('button', { name: 'Approve' }));
    expect(await line.findByRole('alert')).toBeTruthy();
  });

  it('takes up an idea', async () => {
    mocks.reviewIdea.mockResolvedValue({ id: 'i1', status: 'approved' });
    fireEvent.click(within(screen.getByTestId('decision-idea')).getAllByRole('button')[1]);
    await waitFor(() => expect(screen.queryByTestId('decision-idea')).toBeNull());
    expect(mocks.reviewIdea).toHaveBeenCalledWith('i1', { status: 'approved' });
  });

  it('moves the work suggested between two people in one press', async () => {
    mocks.assign.mockResolvedValue('given');
    const card = within(screen.getByTestId('team-load'));
    expect(card.getByText('3 late')).toBeTruthy();
    expect(card.getByText('2 tasks could move: Bold → Saran')).toBeTruthy();

    fireEvent.click(card.getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(mocks.assign.mock.calls).toEqual([['t8', 'b'], ['t9', 'b']]));
  });
});

describe('decisions that could not all be read', () => {
  const show = (day: HomeDay, failed: HomeFailures) =>
    render(
      <MemoryRouter>
        <DecisionList day={{ tasks: [], ...day }} failed={failed} change={vi.fn()} assign={mocks.assign} />
      </MemoryRouter>,
    );

  it('says a list is missing instead of saying that nothing waits', () => {
    show({ ideas: [], expenses: [] }, new Set(['requests']));
    expect(screen.getByRole('alert').textContent).toContain('could not be read');
    expect(screen.queryByText('Nothing is waiting for your decision.')).toBeNull();
  });

  it('says nothing waits once every list is read', () => {
    show({ requests: [], ideas: [], expenses: [] }, none);
    expect(screen.getByText('Nothing is waiting for your decision.')).toBeTruthy();
  });
});
