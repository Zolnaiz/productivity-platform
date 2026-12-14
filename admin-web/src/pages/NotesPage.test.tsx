/** Unit test for NotesPage.tsx: writing a note, pinning it, a reminder day, turning it into a task, deleting it. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NotesPage from './NotesPage';

const mocks = vi.hoisted(() => ({
  getNotes: vi.fn(),
  createNote: vi.fn(),
  updateNote: vi.fn(),
  noteToTask: vi.fn(),
  deleteNote: vi.fn(),
}));

vi.mock('../services/productivity.service', () => ({ productivityService: mocks }));

const note = (over: Record<string, unknown> = {}) => ({
  id: 'n1',
  title: 'Supplier call',
  content: 'Ask about the late pallets',
  tag: 'work',
  createdAt: '2026-12-01',
  pinned: false,
  remindOn: null,
  taskId: null,
  ...over,
});

describe('NotesPage', () => {
  beforeEach(() => {
    Object.values(mocks).forEach((mock) => mock.mockReset());
    mocks.getNotes.mockResolvedValue([]);
  });

  afterEach(() => vi.restoreAllMocks());

  it('says the notes could not be loaded, rather than inviting a first one', async () => {
    mocks.getNotes.mockRejectedValue(new Error('offline'));
    render(<NotesPage />);

    expect((await screen.findByRole('alert')).textContent).toContain('could not be loaded');
    expect(screen.queryByText('No notes yet')).toBeNull();
  });

  it('invites the first note when there are none', async () => {
    render(<NotesPage />);

    expect(await screen.findByText('No notes yet')).toBeTruthy();
  });

  it('writes a note once however often the form is sent while it is on its way', async () => {
    let finish: (value: unknown) => void = () => undefined;
    mocks.createNote.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<NotesPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'New note' }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Shift handover' } });
    fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: 'Line 3 is short of gloves' } });
    const form = screen.getByRole('button', { name: 'Add note' }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    finish(note({ id: 'n2', title: 'Shift handover' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add note' })).toBeNull());
    expect(mocks.createNote).toHaveBeenCalledTimes(1);
  });

  it('adds a new note at the top, dated today, and closes the form', async () => {
    mocks.getNotes.mockResolvedValue([note({ id: 'old', title: 'Older note' })]);
    mocks.createNote.mockImplementation(async (payload) => ({ id: 'n2', ...payload }));
    render(<NotesPage />);
    await screen.findByText('Older note');

    fireEvent.click(screen.getByRole('button', { name: 'New note' }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Shift handover' } });
    fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: 'Line 3 is short of gloves' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));

    await waitFor(() => expect(mocks.createNote).toHaveBeenCalled());
    const payload = mocks.createNote.mock.calls[0][0];
    expect(payload).toMatchObject({ title: 'Shift handover', content: 'Line 3 is short of gloves', tag: 'work' });
    expect(payload.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const headings = await screen.findAllByRole('heading', { level: 2 });
    expect(headings.map((heading) => heading.textContent)).toEqual(['Shift handover', 'Older note']);
    expect(screen.queryByRole('button', { name: 'Add note' })).toBeNull();
  });

  it('keeps the note out of the list when the server refuses it', async () => {
    mocks.createNote.mockRejectedValue(new Error('refused'));
    render(<NotesPage />);
    await screen.findByText('No notes yet');

    fireEvent.click(screen.getByRole('button', { name: 'New note' }));
    fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Shift handover' } });
    fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: 'Gloves' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));

    await waitFor(() => expect(mocks.createNote).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { level: 2, name: 'Shift handover' })).toBeNull();
  });

  it('pins a note, which moves it to the top', async () => {
    mocks.getNotes.mockResolvedValue([note({ id: 'a', title: 'First' }), note({ id: 'b', title: 'Second' })]);
    mocks.updateNote.mockResolvedValue({ pinned: true });
    render(<NotesPage />);
    await screen.findByText('Second');

    const pins = screen.getAllByRole('button', { name: 'Pin' });
    fireEvent.click(pins[1]);

    await waitFor(() => expect(mocks.updateNote).toHaveBeenCalledWith('b', { pinned: true }));
    await waitFor(() =>
      expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Second', 'First']),
    );
    expect(screen.getByRole('button', { name: 'Pinned' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('sets and clears the day to be reminded on', async () => {
    mocks.getNotes.mockResolvedValue([note()]);
    // The server answers with what it now holds, which is what the date field then shows.
    mocks.updateNote.mockImplementation(async (_id, update) => update);
    render(<NotesPage />);
    await screen.findByText('Supplier call');

    const day = screen.getByLabelText('Remind me on');
    fireEvent.change(day, { target: { value: '2026-12-24' } });
    await waitFor(() => expect(mocks.updateNote).toHaveBeenCalledWith('n1', { remindOn: '2026-12-24' }));

    fireEvent.change(day, { target: { value: '' } });
    await waitFor(() => expect(mocks.updateNote).toHaveBeenLastCalledWith('n1', { remindOn: null }));
  });

  it('turns a note into a task, after which it says so instead of offering it again', async () => {
    mocks.getNotes.mockResolvedValue([note({ pinned: true })]);
    mocks.noteToTask.mockResolvedValue({ taskId: 't9' });
    render(<NotesPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Make it my task' }));

    expect(await screen.findByText('Now a task')).toBeTruthy();
    expect(mocks.noteToTask).toHaveBeenCalledWith('n1');
    expect(screen.queryByRole('button', { name: 'Make it my task' })).toBeNull();
    // A pin is a reminder of something to do; once it is a task, the task is the reminder.
    expect(screen.getByRole('button', { name: 'Pin' })).toBeTruthy();
  });

  it('deletes a note only once the person confirms', async () => {
    mocks.getNotes.mockResolvedValue([note()]);
    mocks.deleteNote.mockResolvedValue(undefined);
    render(<NotesPage />);

    const remove = await screen.findByRole('button', { name: 'Delete the note “Supplier call”' });
    fireEvent.click(remove);
    expect(await screen.findByText('Delete the note “Supplier call”?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(mocks.deleteNote).not.toHaveBeenCalled();

    fireEvent.click(remove);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(mocks.deleteNote).toHaveBeenCalledWith('n1'));
    expect(await screen.findByText('No notes yet')).toBeTruthy();
  });

  it('keeps a note on screen when deleting it fails', async () => {
    mocks.getNotes.mockResolvedValue([note()]);
    mocks.deleteNote.mockRejectedValue(new Error('offline'));
    render(<NotesPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Delete the note “Supplier call”' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mocks.deleteNote).toHaveBeenCalled());
    expect(screen.getByRole('heading', { level: 2, name: 'Supplier call' })).toBeTruthy();
    expect(screen.queryByText('No notes yet')).toBeNull();
  });
});
