/** Unit test for ImportTasks.tsx: bringing tasks in from a file. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ImportTasks from './ImportTasks';

const mocks = vi.hoisted(() => ({ importTasks: vi.fn() }));
vi.mock('../../services/taskImport.service', () => ({ taskImportService: mocks, TASK_IMPORT_MAX: 3 }));

const choose = (text: string) => userEvent.upload(screen.getByLabelText('File'), new File([text], 'tasks.csv', { type: 'text/csv' }));

describe('bringing tasks in from a file', () => {
  beforeEach(() => mocks.importTasks.mockReset());

  it('says what is wrong with which line, then saves the good ones', async () => {
    mocks.importTasks.mockImplementation(async (_rows, dryRun) => ({
      dryRun,
      total: 2,
      valid: 1,
      newProjects: ['Line 2'],
      rows: [{ row: 1, title: 'Paint', status: 'ok' }, { row: 2, title: 'Weld', status: 'error', error: 'assignee_unknown' }],
    }));
    const onDone = vi.fn();
    render(<ImportTasks onDone={onDone} />);

    await choose('Task,Project,Assignee\nPaint,Line 2,\nWeld,,Nobody\n');
    expect(await screen.findByText('Nobody here has this name or e-mail')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Line 2');
    expect(onDone).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Add 1 tasks' }));
    expect(await screen.findByText(/^1 of 2 tasks added/)).toBeTruthy();
    expect(mocks.importTasks.mock.calls.map(([, dryRun]) => dryRun)).toEqual([true, false]);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^Add/ })).toBeNull();
  });

  it.each([
    ['Paint,Line 2\n', /heading/],
    ['Task\n', /No rows/],
    ['Task\na\nb\nc\nd\n', /at most 3/],
  ])('sends nothing for %j and says why', async (text, reason) => {
    render(<ImportTasks onDone={vi.fn()} />);
    await choose(text);
    expect((await screen.findByRole('alert')).textContent).toMatch(reason);
    expect(mocks.importTasks).not.toHaveBeenCalled();
  });
});
