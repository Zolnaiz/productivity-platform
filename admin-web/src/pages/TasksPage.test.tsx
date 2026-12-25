/** Unit test for TasksPage.tsx: narrowing the board, opening a task by its address, and changing work from there. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import TasksPage from './TasksPage';

const renderPage = (path = '/tasks') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/tasks/:taskId?" element={<TasksPage />} />
      </Routes>
      <Address />
    </MemoryRouter>,
  );

/** Where the page has taken the browser. */
const Address = () => {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
};
const address = () => screen.getByTestId('address').textContent;

const mocks = vi.hoisted(() => ({
  getTasks: vi.fn(),
  getProjects: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  getMembers: vi.fn(),
  cards: vi.fn(),
  documents: vi.fn(),
  submit: vi.fn(),
  askOverLimit: vi.fn(),
  permissions: ['tasks:create', 'tasks:update'] as string[],
  user: undefined as { id: string } | undefined,
}));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: (permission: string) => mocks.permissions.includes(permission), user: mocks.user }),
}));

vi.mock('../services/operations.service', () => ({
  operationsService: {
    getTasks: mocks.getTasks,
    getProjects: mocks.getProjects,
    createTask: mocks.createTask,
    updateTask: mocks.updateTask,
    deleteTask: mocks.deleteTask,
  },
}));

vi.mock('../services/people.service', () => ({
  peopleService: { getMembers: mocks.getMembers },
}));
vi.mock('../services/org.service', () => ({ orgService: { cards: mocks.cards } }));

// The parts of an open task load their own records and have tests of their own; here they only need not reach a network.
vi.mock('../services/projectPlan.service', () => ({ projectPlanService: { checklist: vi.fn().mockResolvedValue([]) } }));
vi.mock('../services/taskComments.service', () => ({ taskCommentsService: { list: vi.fn().mockResolvedValue([]) } }));
vi.mock('../services/requests.service', () => ({ requestsService: { askOverLimit: mocks.askOverLimit } }));
vi.mock('../components/notifications/TaskReceipts', () => ({ default: () => null }));
vi.mock('../services/workload.service', () => ({
  workloadService: { preview: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../services/deliverables.service', () => ({
  deliverablesService: { list: mocks.documents, submit: mocks.submit },
}));

const documents = (status: string, files: unknown[] = []) => ({
  review: { status, note: null, reviewedBy: null, reviewedAt: null, submittedAt: null },
  files,
});

/** The card of a task, which is the link that opens it. */
const card = (title: string) => screen.findByRole('link', { name: new RegExp(title) });
const openDetails = async (title: string) => fireEvent.click(await card(title));
const cards = () => screen.queryAllByTestId('task-card');
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true';

const members = [
  { id: 'u1', firstName: 'Bat', lastName: 'Erdene', isActive: true },
  { id: 'u2', firstName: 'Saran', lastName: 'Tuya', isActive: true },
];

const reset = () => {
  vi.clearAllMocks();
  mocks.permissions = ['tasks:create', 'tasks:update'];
  mocks.user = undefined;
  localStorage.clear();
  mocks.getProjects.mockResolvedValue([{ id: 'p1', name: 'Warehouse 5S', status: 'active', progress: 0 }]);
  mocks.getMembers.mockResolvedValue(members);
  mocks.cards.mockResolvedValue([]);
  mocks.documents.mockResolvedValue(documents('none'));
};

describe('giving work to somebody', () => {
  beforeEach(() => {
    reset();
    mocks.getTasks.mockResolvedValue([
      { id: 't1', title: 'Label the racking', status: 'todo', priority: 'high', assigneeId: 'u1', projectId: 'p1' },
      { id: 't2', title: 'Sweep the dock', status: 'todo', priority: 'low' },
    ]);
  });

  const newTask = async (title: string, assigneeId?: string) => {
    fireEvent.click(await screen.findByRole('button', { name: 'Add task' }));
    const form = within(screen.getByRole('dialog'));
    fireEvent.change(form.getByLabelText('Task title'), { target: { value: title } });
    if (assigneeId) fireEvent.change(form.getByLabelText('For'), { target: { value: assigneeId } });
    fireEvent.click(form.getByRole('button', { name: 'Add task' }));
  };

  it('shows who each task is for, and which has nobody', async () => {
    renderPage();

    await waitFor(() => expect(cards()).toHaveLength(2));
    const [racking, dock] = cards();
    await waitFor(() => expect(racking.textContent).toContain('Bat'));
    expect(racking.textContent).toContain('Warehouse 5S');
    expect(dock.textContent).toContain('Nobody on it');
  });

  it('creates a task for a person, and keeps the server’s copy', async () => {
    // Keeping the placeholder's local id sent the next change for a task that did not exist.
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Audit the paint store', status: 'todo', priority: 'medium', assigneeId: 'u2' });
    mocks.updateTask.mockResolvedValue({ id: 'server-id', status: 'in_progress' });
    renderPage();
    await waitFor(() => expect(screen.getAllByRole('option', { name: 'Saran Tuya' }).length).toBeGreaterThan(0));

    await newTask('Audit the paint store', 'u2');
    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ assigneeId: 'u2' })));

    await openDetails('Audit the paint store');
    expect(address()).toBe('/tasks/server-id');
    fireEvent.change(await screen.findByLabelText('Status for Audit the paint store'), { target: { value: 'in_progress' } });
    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('server-id', { status: 'in_progress' }));
  });

  it('puts what was just added at the head of its column, where it is seen', async () => {
    mocks.getTasks.mockResolvedValue(
      ['1', '2', '3', '4'].map((id) => ({ id, title: `Dated ${id}`, status: 'todo', priority: 'low', dueDate: `2026-01-0${id}` })),
    );
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'No hurry', status: 'todo', priority: 'medium' });
    renderPage();
    await waitFor(() => expect(cards()).toHaveLength(3));

    await newTask('No hurry');
    await waitFor(() => expect(within(cards()[0]).getByRole('link').getAttribute('href')).toBe('/tasks/server-id'));
    expect(cards()[0].textContent).toContain('No hurry');
  });

  it('asks an administrator for work past the person’s limit, leaving it with nobody meanwhile', async () => {
    mocks.createTask.mockRejectedValueOnce({ response: { status: 409, data: { errorCode: 'ASSIGNMENT_OVER_LIMIT' } } });
    renderPage();
    await waitFor(() => expect(screen.getAllByRole('option', { name: 'Saran Tuya' }).length).toBeGreaterThan(0));
    await newTask('One more', 'u2');

    mocks.createTask.mockResolvedValueOnce({ id: 'server-id', title: 'One more', status: 'todo', priority: 'medium' });
    fireEvent.click(await screen.findByRole('button', { name: 'Ask an administrator to give it' }));

    await waitFor(() => expect(mocks.askOverLimit).toHaveBeenCalledWith('server-id', 'u2'));
    expect(mocks.createTask.mock.calls[1][0]).not.toHaveProperty('assigneeId');
    expect(await screen.findByText(/their manager has been asked/)).toBeTruthy();
  });

  it('gives back what was typed when the server does not take it', async () => {
    // The form was emptied before the server had answered: whatever was typed went with one 502.
    mocks.createTask.mockRejectedValue({ response: { status: 502 } });
    renderPage();
    await screen.findAllByTestId('task-card');

    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Audit the paint store' } });
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'Shelf by shelf, with photos' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add task' }));

    const form = await screen.findByRole('dialog');
    await waitFor(() => expect(within(form).getByRole('alert').textContent).toContain('Could not save the task.'));
    expect((within(form).getByLabelText('Task title') as HTMLInputElement).value).toBe('Audit the paint store');
    expect((within(form).getByLabelText('Details') as HTMLInputElement).value).toBe('Shelf by shelf, with photos');

    // Sent again and taken, the form is done with.
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Audit the paint store', status: 'todo', priority: 'medium' });
    fireEvent.click(within(form).getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await card('Audit the paint store')).toBeTruthy();
  });

  it('hands a task to somebody else, and takes it off them', async () => {
    mocks.updateTask.mockResolvedValue(undefined);
    renderPage();
    await openDetails('Label the racking');
    const who = await screen.findByLabelText('Who Label the racking is for');

    fireEvent.change(who, { target: { value: 'u2' } });
    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('t1', { assigneeId: 'u2' }));

    fireEvent.change(who, { target: { value: '' } });
    await waitFor(() => expect(mocks.updateTask).toHaveBeenLastCalledWith('t1', { assigneeId: null }));
  });

  it('says why a task under review cannot change hands, and keeps its holder', async () => {
    mocks.updateTask.mockRejectedValue({ response: { status: 409, data: { errorCode: 'DELIVERABLE_LOCKED' } } });
    renderPage();
    await openDetails('Label the racking');
    const who = (await screen.findByLabelText('Who Label the racking is for')) as HTMLSelectElement;
    await waitFor(() => expect(who.value).toBe('u1'));

    fireEvent.change(who, { target: { value: 'u2' } });

    expect(await screen.findByText(/waiting for review/)).toBeTruthy();
    await waitFor(() => expect(who.value).toBe('u1'));
  });

  it('does not offer to give work out to somebody the server would refuse', async () => {
    mocks.permissions = ['tasks:update'];
    renderPage();
    await openDetails('Label the racking');

    expect(screen.queryByRole('button', { name: 'Add task' })).toBeNull();
    expect(screen.queryByLabelText('Whose work')).toBeNull();
    expect(screen.queryByLabelText('Who Label the racking is for')).toBeNull();
    // Moving one's own work along stays.
    expect(screen.getByLabelText('Status for Label the racking')).toBeTruthy();
  });

  it('opened from a day on the calendar, the new task is due that day', async () => {
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Order gloves', status: 'todo', priority: 'medium', dueDate: '2026-12-18' });
    renderPage('/tasks?due=2026-12-18');

    // The form is already open, the day filled in and the cursor in the title; a reload would not open it again.
    expect(((await screen.findByLabelText('Due date')) as HTMLInputElement).value).toBe('2026-12-18');
    await waitFor(() => expect(address()).toBe('/tasks'));
    const title = screen.getByLabelText('Task title');
    expect(document.activeElement).toBe(title);
    fireEvent.change(title, { target: { value: 'Order gloves' } });
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Add task' }));

    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Order gloves', dueDate: '2026-12-18' })));
  });

  it('a day on the calendar opens nothing for somebody who may not give out work', async () => {
    mocks.permissions = ['tasks:update'];
    renderPage('/tasks?due=2026-12-18');

    await screen.findAllByTestId('task-card');
    expect(screen.queryByLabelText('Task title')).toBeNull();
  });
});

describe('narrowing the board', () => {
  beforeEach(() => {
    reset();
    mocks.user = { id: 'u1' };
    mocks.getTasks.mockResolvedValue([
      { id: 't1', title: 'Label the racking', status: 'todo', priority: 'high', assigneeId: 'u1', projectId: 'p1' },
      { id: 't2', title: 'Sweep the dock', status: 'todo', priority: 'low', assigneeId: 'u2', dueDate: '2020-01-01' },
      { id: 't3', title: 'Mend the gate', status: 'todo', priority: 'low' },
      { id: 't4', title: 'Paint the lines', status: 'done', priority: 'low', assigneeId: 'u3' },
    ]);
  });

  it('says how much is open and late, and keeps each choice in the address', async () => {
    renderPage();
    expect(await screen.findByText('3 open, 1 of them late')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Mine' }));
    expect(cards()).toHaveLength(1);
    expect(address()).toBe('/tasks?who=mine');
    expect(screen.getByText('1 open, none late')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Everybody' }));
    expect(address()).toBe('/tasks');

    fireEvent.click(screen.getByRole('button', { name: 'Late 1' }));
    expect(cards()).toHaveLength(1);
    expect(address()).toBe('/tasks?show=late');
    // Pressed again, it lets go.
    fireEvent.click(screen.getByRole('button', { name: 'Late 1' }));
    expect(cards()).toHaveLength(3);
  });

  it('shows what a figure of the home page counted: the late work, or the work with nobody on it', async () => {
    const { unmount } = renderPage('/tasks?show=late');
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(cards()[0].textContent).toContain('Sweep the dock');
    unmount();

    renderPage('/tasks?show=unassigned');
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(cards()[0].textContent).toContain('Mend the gate');
    expect(pressed('Nobody on it 1')).toBe(true);
  });

  it('narrows to one person, who then gets the new work', async () => {
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Fix the door', status: 'todo', priority: 'medium', assigneeId: 'u2' });
    renderPage();
    await waitFor(() => expect(screen.getAllByRole('option', { name: 'Saran Tuya' }).length).toBeGreaterThan(0));

    fireEvent.change(screen.getByLabelText('Whose work'), { target: { value: 'u2' } });
    expect(cards()).toHaveLength(1);
    expect(address()).toBe('/tasks?who=u2');

    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    const form = within(screen.getByRole('dialog'));
    fireEvent.change(form.getByLabelText('Task title'), { target: { value: 'Fix the door' } });
    fireEvent.click(form.getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ assigneeId: 'u2' })));
  });

  it('narrows to my own department, once it is known which one that is', async () => {
    mocks.cards.mockResolvedValue([
      { userId: 'u1', department: { id: 'd1', name: 'Warehouse' } },
      { userId: 'u2', department: { id: 'd1', name: 'Warehouse' } },
      { userId: 'u3', department: { id: 'd2', name: 'Office' } },
    ]);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'My department' }));
    expect(cards().map((one) => one.textContent)).toEqual([expect.stringContaining('Sweep the dock'), expect.stringContaining('Label the racking')]);
  });

  it('opened from a project, shows only its work and files new work under it', async () => {
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Mark the walkways', status: 'todo', priority: 'medium', projectId: 'p1' });
    renderPage('/tasks?project=p1');
    await waitFor(() => expect(cards()).toHaveLength(1));
    await waitFor(() => expect((screen.getByLabelText('Project') as HTMLSelectElement).value).toBe('p1'));

    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    const form = within(screen.getByRole('dialog'));
    fireEvent.change(form.getByLabelText('Task title'), { target: { value: 'Mark the walkways' } });
    fireEvent.click(form.getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1' })));

    fireEvent.change(screen.getByLabelText('Project'), { target: { value: '' } });
    expect(address()).toBe('/tasks');
  });

  it('says so when nothing matches, with the way back to everything', async () => {
    renderPage('/tasks?project=gone');
    expect(await screen.findByText(/No work matches/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show all work' }));
    expect(cards()).toHaveLength(3);
  });

  it('opens on the person’s own work when they are given work rather than giving it', async () => {
    mocks.permissions = ['tasks:update'];
    renderPage();
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(cards()[0].textContent).toContain('Label the racking');
  });
});

describe('opening a task by its address', () => {
  beforeEach(() => {
    reset();
    mocks.getTasks.mockResolvedValue([
      { id: 't1', title: 'Label the racking', status: 'in_progress', priority: 'high', assigneeId: 'u1' },
      { id: 't2', title: 'Sweep the dock', status: 'todo', priority: 'low' },
    ]);
  });
  afterEach(() => vi.restoreAllMocks());

  it('opens it over the board on a phone, and closing it goes back to the board as it was narrowed', async () => {
    renderPage('/tasks/t2?show=unassigned');

    const dialog = await screen.findByRole('dialog');
    expect(dialog.textContent).toContain('Sweep the dock');
    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(address()).toBe('/tasks?show=unassigned'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens it beside the board where there is room, its card marked, and gives the keyboard back on closing', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query) => ({ matches: true, media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
    );
    renderPage();
    await openDetails('Sweep the dock');

    const panel = await screen.findByRole('complementary', { name: 'Sweep the dock' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect((await card('Sweep the dock')).getAttribute('aria-current')).toBe('true');
    expect(document.activeElement).toBe(within(panel).getByRole('heading', { name: 'Sweep the dock' }));

    // Another card is opened in the same panel, and the keyboard goes to it rather than back to the first card.
    await openDetails('Label the racking');
    await new Promise((settled) => setTimeout(settled, 10));
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Label the racking' }));

    await openDetails('Sweep the dock');
    fireEvent.keyDown(screen.getByRole('complementary', { name: 'Sweep the dock' }), { key: 'Escape' });
    await waitFor(() => expect(address()).toBe('/tasks'));
    const link = await card('Sweep the dock');
    await waitFor(() => expect(document.activeElement).toBe(link));
  });

  it('says so when the task is gone', async () => {
    renderPage('/tasks/deleted');
    expect(await screen.findByText(/This task was deleted/)).toBeTruthy();
    expect(cards()).toHaveLength(2);
  });

  it('hands finished work in with the documents that wait', async () => {
    mocks.documents.mockResolvedValue(documents('returned', [{ id: 'f1', fileName: 'plan.pdf', version: 1, sizeBytes: 10 }]));
    mocks.submit.mockResolvedValue(documents('submitted'));
    mocks.updateTask.mockResolvedValue(undefined);
    renderPage('/tasks/t1');

    fireEvent.click(await screen.findByRole('button', { name: 'Send for review' }));
    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('t1', { status: 'review' }));
    expect(mocks.submit).toHaveBeenCalledWith('t1');
    expect(within(screen.getByTestId('column-review')).getByTestId('card-review-status').textContent).toBe('Under review');
  });

  it('does not move the task when its documents could not be sent', async () => {
    mocks.documents.mockResolvedValue(documents('none', [{ id: 'f1', fileName: 'plan.pdf', version: 1, sizeBytes: 10 }]));
    mocks.submit.mockRejectedValue(new Error('offline'));
    renderPage('/tasks/t1');

    fireEvent.click(await screen.findByRole('button', { name: 'Send for review' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(mocks.updateTask).not.toHaveBeenCalled();
  });
});

/** A task raised by mistake can be taken back - by a manager, once asked. */
describe('taking back a task', () => {
  beforeEach(() => {
    reset();
    mocks.getTasks.mockResolvedValue([{ id: 't1', title: 'Label the racking twice', status: 'todo', priority: 'low' }]);
  });
  const confirm = async () => {
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Label the racking twice' }));
    const [, question] = screen.getAllByRole('dialog');
    fireEvent.click(within(question).getByRole('button', { name: 'Delete' }));
  };

  it('asks, then takes it off the board and the server', async () => {
    mocks.permissions = ['tasks:create', 'tasks:update', 'tasks:delete'];
    mocks.deleteTask.mockResolvedValue({ id: 't1', deleted: true });
    renderPage('/tasks/t1');
    await confirm();

    await waitFor(() => expect(mocks.deleteTask).toHaveBeenCalledWith('t1'));
    expect(screen.queryByText('Label the racking twice')).toBeNull();
    // Not "this task was deleted", which is for somebody who follows a link to it.
    expect(address()).toBe('/tasks');
  });

  it('puts it back when the server keeps it', async () => {
    mocks.permissions = ['tasks:delete'];
    mocks.deleteTask.mockRejectedValue(new Error('offline'));
    renderPage('/tasks/t1');
    await confirm();

    expect(await screen.findByText('The task could not be deleted. Try again.')).toBeTruthy();
    expect(screen.getByText('Label the racking twice')).toBeTruthy();
  });

  it('offers nothing to somebody who may not', async () => {
    mocks.permissions = ['tasks:update'];
    renderPage('/tasks/t1');

    expect(await screen.findByTestId('task-details')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete Label the racking twice' })).toBeNull();
  });
});

describe('working the board', () => {
  beforeEach(() => {
    reset();
    mocks.getTasks.mockResolvedValue([
      { id: 't1', title: 'Label the racking', status: 'todo', priority: 'high', assigneeId: 'u1', dueDate: '2099-12-01' },
      { id: 't2', title: 'Sweep the dock', status: 'todo', priority: 'low', dueDate: '2020-01-01' },
      { id: 't3', title: 'Paint the lines', status: 'done', priority: 'low' },
    ]);
  });

  const drag = async (title: string, column: string) => {
    const link = await card(title);
    const carried = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, value: string) => carried.set(type, value),
      getData: (type: string) => carried.get(type) ?? '',
      effectAllowed: 'move',
    };
    fireEvent.dragStart(link, { dataTransfer });
    fireEvent.dragOver(screen.getByTestId(column), { dataTransfer });
    fireEvent.drop(screen.getByTestId(column), { dataTransfer });
  };

  it('moves a card to the column it is dropped on, a folded one too', async () => {
    mocks.updateTask.mockResolvedValue(undefined);
    renderPage();
    await drag('Label the racking', 'column-in_progress');
    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('t1', { status: 'in_progress' }));
    expect(within(screen.getByTestId('column-in_progress')).getByText('Label the racking')).toBeTruthy();

    await drag('Sweep the dock', 'column-done');
    await waitFor(() => expect(mocks.updateTask).toHaveBeenLastCalledWith('t2', { status: 'done' }));
  });

  it('keeps finished work folded until it is asked for', async () => {
    renderPage();
    await waitFor(() => expect(cards()).toHaveLength(2));
    expect(screen.queryByText('Paint the lines')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open the column Done, 1 tasks' }));
    expect(await card('Paint the lines')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fold' }));
    expect(screen.queryByText('Paint the lines')).toBeNull();
  });

  it('opens a column with its three most pressing cards and shows the rest when asked', async () => {
    mocks.getTasks.mockResolvedValue(
      ['5', '4', '3', '2', '1'].map((id) => ({ id, title: `Task ${id}`, status: 'todo', priority: 'low', dueDate: `2026-01-0${id}` })),
    );
    renderPage('/tasks/5');
    // The open task's card is there although it is not among the first three.
    await waitFor(() => expect(cards().map((one) => one.textContent?.slice(0, 6))).toEqual(['Task 1', 'Task 2', 'Task 3', 'Task 5']));
    fireEvent.click(screen.getByRole('button', { name: 'Show 1 more' }));
    expect(cards()).toHaveLength(5);
  });

  it('reads as a list, late work first and finished work last, and ticks work off', async () => {
    mocks.updateTask.mockResolvedValue(undefined);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'List' }));

    const rows = within(await screen.findByTestId('task-list')).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Sweep the dock'),
      expect.stringContaining('Label the racking'),
      expect.stringContaining('Paint the lines'),
    ]);
    expect(rows[0].textContent).toContain('late');

    fireEvent.click(screen.getByRole('button', { name: 'Sweep the dock done' }));
    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('t2', { status: 'done' }));
  });

  it('remembers the view for next time', async () => {
    const { unmount } = renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Calendar' }));
    expect(await screen.findByTestId('task-month')).toBeTruthy();
    unmount();

    renderPage();
    expect(await screen.findByTestId('task-month')).toBeTruthy();
  });
});
