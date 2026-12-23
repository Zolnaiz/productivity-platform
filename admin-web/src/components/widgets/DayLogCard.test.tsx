/** Unit test for DayLogCard.tsx: the day written up from what was finished, with the hours the person said. */
import { useCallback, useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayLogEntry, WorkTask } from '../../types/operations.types';
import DayLogCard from './DayLogCard';
import type { ChangeHome, HomeDay } from './useHomeDay';

const mocks = vi.hoisted(() => ({ createDayLog: vi.fn() }));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('../../services/operations.service', () => ({ operationsService: mocks }));

const Page = ({ start }: { start: HomeDay }) => {
  const [day, setDay] = useState(start);
  const change = useCallback<ChangeHome>((key, next) => setDay((current) => ({ ...current, [key]: next(current[key]!) })), []);
  return (
    <MemoryRouter>
      <DayLogCard day={day} change={change} />
    </MemoryRouter>
  );
};

const done = (id: string, title: string, hours: number): WorkTask => ({
  id,
  title,
  status: 'done',
  priority: 'medium',
  assigneeId: 'u1',
  actualHours: hours,
  completedAt: new Date(2026, 11, 23, 11).toISOString(),
});
const twoTasks = [done('a', 'Change the belt', 3), done('b', 'Tidy the tool board', 1.5)];
const page = (start: HomeDay = {}) => render(<Page start={{ tasks: twoTasks, workLogs: [], timeEntries: [], ...start }} />);
const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save' }));

describe('the day’s log', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 23, 17, 0));
    mocks.createDayLog.mockReset().mockImplementation(async (logDate: string, entries: DayLogEntry[]) =>
      entries.map((entry, index) => ({
        workLog: { id: `l${index}`, userId: 'u1', logDate, ...entry },
        timeEntry: { id: `e${index}`, userId: 'u1', workDate: logDate, workLogId: `l${index}`, hours: entry.hours, taskId: entry.taskId },
      })),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves the ticked tasks with their hours and the rest of the day as one more entry', async () => {
    page();
    expect(screen.getByText('Not written')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Anything to add (optional)'), { target: { value: 'Helped the night shift' } });
    fireEvent.click(screen.getByLabelText('7.5'));
    save();

    await waitFor(() => expect(screen.getByText('Written')).toBeTruthy());
    expect(mocks.createDayLog).toHaveBeenCalledWith('2026-12-23', [
      { taskId: 'a', summary: 'Change the belt', hours: 3 },
      { taskId: 'b', summary: 'Tidy the tool board', hours: 1.5 },
      { summary: 'Helped the night shift', hours: 3 },
    ]);
    expect(screen.getByText('You logged 7.5 hours today.')).toBeTruthy();
  });

  it('leaves out an unticked task and takes the hours as corrected', async () => {
    page();
    fireEvent.click(screen.getByLabelText('Tidy the tool board'));
    fireEvent.change(screen.getByLabelText('Hours on “Change the belt”'), { target: { value: '4' } });
    fireEvent.click(screen.getByLabelText('4'));
    save();

    await waitFor(() => expect(mocks.createDayLog).toHaveBeenCalledWith('2026-12-23', [{ taskId: 'a', summary: 'Change the belt', hours: 4 }]));
  });

  it('asks how long the day was instead of guessing, and does not take fewer hours than the tasks', () => {
    page();
    save();
    expect(screen.getByRole('alert').textContent).toBe('Choose how many hours you worked today.');

    fireEvent.click(screen.getByLabelText('4'));
    save();
    expect(screen.getByRole('alert').textContent).toContain('add up to 4.5 hours');
    expect(mocks.createDayLog).not.toHaveBeenCalled();
  });

  it('wants a word on a day with nothing finished', () => {
    page({ tasks: [] });
    fireEvent.click(screen.getByLabelText('8'));
    save();
    expect(screen.getByRole('alert').textContent).toBe('Say briefly what you did.');
  });

  it('asks again only for what was finished after the day was written, on top of its hours', async () => {
    page({
      workLogs: [{ id: 'l', userId: 'u1', logDate: '2026-12-23', taskId: 'a', summary: 'Change the belt', hours: 3 }],
      timeEntries: [{ id: 'e', userId: 'u1', workDate: '2026-12-23', workLogId: 'l', taskId: 'a', hours: 3 }],
    });
    expect(screen.queryByLabelText('Change the belt')).toBeNull();
    // 3 written and 1.5 more: said to be the day until the person says otherwise.
    expect((screen.getByLabelText('Total hours worked', { selector: 'input' }) as HTMLInputElement).value).toBe('4.5');
    save();

    await waitFor(() => expect(mocks.createDayLog).toHaveBeenCalledWith('2026-12-23', [{ taskId: 'b', summary: 'Tidy the tool board', hours: 1.5 }]));
  });

  it('keeps the form when the server refuses', async () => {
    mocks.createDayLog.mockRejectedValue({ response: { status: 400, data: { errorCode: 'VALIDATION_FAILED' } } });
    page();
    fireEvent.click(screen.getByLabelText('8'));
    save();
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByLabelText('Change the belt')).toBeTruthy();
  });
});
