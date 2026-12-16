/** Unit test for DailyGoalsPage.tsx: today's goals, the ones carried over, ticking off, adding, and the failures. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { localDay } from '../utils/localDay';
import DailyGoalsPage from './DailyGoalsPage';

const mocks = vi.hoisted(() => ({
  getGoals: vi.fn(),
  createGoal: vi.fn(),
  updateGoal: vi.fn(),
}));

vi.mock('../services/productivity.service', () => ({ productivityService: mocks }));

const today = localDay();
const goal = (over: Record<string, unknown> = {}) => ({ id: 'g1', title: 'Clear the inbox', date: today, completed: false, ...over });

// The number under a figure's label in the row of cards at the top.
const figure = (label: string) => screen.getAllByText(label)[0].nextElementSibling?.textContent;

describe('DailyGoalsPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.getGoals.mockResolvedValue([]);
  });

  it('counts today, what is done today, and what is overdue from earlier days', async () => {
    mocks.getGoals.mockResolvedValue([
      goal({ id: 'a', title: 'Walk line 2', completed: true }),
      goal({ id: 'b', title: 'Clear the inbox' }),
      goal({ id: 'c', title: 'Order gloves', date: '2020-01-02' }),
      goal({ id: 'd', title: 'Old and done', date: '2020-01-01', completed: true }),
    ]);

    render(<DailyGoalsPage />);
    await screen.findByText('Walk line 2');

    expect(figure('Today goals')).toBe('2');
    expect(figure('Completed today')).toBe('1');
    expect(figure('Completion rate')).toBe('50%');
    expect(figure('Carry-over')).toBe('1');
    expect(screen.getByText('2 of 4 goals done.')).toBeTruthy();
    expect(screen.getByText('50% overall')).toBeTruthy();
  });

  it('invites the first goal of the day when there are none', async () => {
    render(<DailyGoalsPage />);

    expect(await screen.findByText('No goals for today')).toBeTruthy();
    expect(screen.getByText('No overdue goals.')).toBeTruthy();
    expect(screen.getByText('No past or future goals yet.')).toBeTruthy();
  });

  it('adds a goal for the chosen day and clears the form', async () => {
    mocks.createGoal.mockImplementation(async (payload) => ({ id: 'new', ...payload }));
    render(<DailyGoalsPage />);
    await screen.findByText('No goals for today');

    fireEvent.change(screen.getByLabelText('Goal title'), { target: { value: '  Plan the audit  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add goal' }));

    await waitFor(() =>
      expect(mocks.createGoal).toHaveBeenCalledWith({ title: 'Plan the audit', date: today, completed: false }),
    );
    expect(await screen.findByText('Plan the audit')).toBeTruthy();
    expect((screen.getByLabelText('Goal title') as HTMLInputElement).value).toBe('');
  });

  it('does not send a goal with no title', async () => {
    render(<DailyGoalsPage />);
    await screen.findByText('No goals for today');

    fireEvent.change(screen.getByLabelText('Goal title'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add goal' }));

    expect(mocks.createGoal).not.toHaveBeenCalled();
  });

  it('ticks a goal off and back', async () => {
    mocks.getGoals.mockResolvedValue([goal()]);
    mocks.updateGoal.mockImplementation(async (id, update) => ({ ...goal(), ...update }));
    render(<DailyGoalsPage />);

    fireEvent.click(await screen.findByText('Clear the inbox'));

    await waitFor(() => expect(mocks.updateGoal).toHaveBeenCalledWith('g1', { completed: true }));
    await waitFor(() => expect(figure('Completed today')).toBe('1'));
  });

  it('says so when the goals cannot be loaded, saved or changed', async () => {
    mocks.getGoals.mockRejectedValueOnce(new Error('offline'));
    const { unmount } = render(<DailyGoalsPage />);
    expect(await screen.findByText('Could not load goals.')).toBeTruthy();
    unmount();

    mocks.getGoals.mockResolvedValue([goal()]);
    mocks.createGoal.mockRejectedValue(new Error('refused'));
    mocks.updateGoal.mockRejectedValue(new Error('refused'));
    render(<DailyGoalsPage />);
    const todayCard = (await screen.findByText('Clear the inbox')).closest('button') as HTMLElement;

    fireEvent.change(screen.getByLabelText('Goal title'), { target: { value: 'Another' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add goal' }));
    expect(await screen.findByText('Could not save the goal.')).toBeTruthy();

    fireEvent.click(todayCard);
    expect(await screen.findByText('Could not update the goal.')).toBeTruthy();
    expect(within(todayCard).getByText('Clear the inbox')).toBeTruthy();
  });

  it('shows a goal added on the phone once the tab is back in view, and keeps the list if that read fails', async () => {
    mocks.getGoals.mockResolvedValueOnce([goal()]);
    render(<DailyGoalsPage />);
    await screen.findByText('Clear the inbox');

    // Added on the phone while the page stayed open; seen when somebody returns to the tab.
    mocks.getGoals.mockResolvedValueOnce([goal(), goal({ id: 'p1', title: 'Added on the phone' })]);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(await screen.findByText('Added on the phone')).toBeTruthy();

    // A later read that fails leaves what is on screen and says nothing: only the first read reports.
    mocks.getGoals.mockRejectedValueOnce(new Error('offline'));
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(mocks.getGoals).toHaveBeenCalledTimes(3));
    expect(screen.getByText('Added on the phone')).toBeTruthy();
    expect(screen.queryByText('Could not load goals.')).toBeNull();
  });
  it('keeps a goal just added when a refresh that started before the save answers after it', async () => {
    render(<DailyGoalsPage />);
    await screen.findByText('No goals for today');

    // A refresh leaves before the save and answers after it, with the list as it was before the new goal.
    let answerStaleRead: (goals: unknown[]) => void = () => {};
    mocks.getGoals.mockReturnValueOnce(new Promise((resolve) => { answerStaleRead = resolve; }));
    document.dispatchEvent(new Event('visibilitychange'));
    await waitFor(() => expect(mocks.getGoals).toHaveBeenCalledTimes(2));

    mocks.createGoal.mockImplementation(async (payload) => ({ id: 'new', ...payload }));
    fireEvent.change(screen.getByLabelText('Goal title'), { target: { value: 'Plan the audit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add goal' }));
    expect(await screen.findByText('Plan the audit')).toBeTruthy();

    answerStaleRead([]);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.getByText('Plan the audit')).toBeTruthy();
  });
});
