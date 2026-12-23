/** Unit test for TasksPage.tsx: giving work to somebody. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import TasksPage from './TasksPage';

const renderPage = (path = '/tasks') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TasksPage />
    </MemoryRouter>,
  );

const mocks = vi.hoisted(() => ({
  getTasks: vi.fn(),
  getProjects: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  getMembers: vi.fn(),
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

// The workload panel and the documents section have their own tests; here they only need not reach a network.
// The checklist and requests have tests of their own; here they would only reach for a server.
vi.mock('../services/projectPlan.service', () => ({ projectPlanService: { checklist: vi.fn().mockResolvedValue([]) } }));
vi.mock('../services/requests.service', () => ({ requestsService: { askOverLimit: vi.fn() } }));
vi.mock('../components/notifications/TaskReceipts', () => ({ default: () => null }));
vi.mock('../services/workload.service', () => ({
  workloadService: { preview: vi.fn().mockResolvedValue([]) },
}));
vi.mock('../services/deliverables.service', () => ({
  deliverablesService: {
    list: vi.fn().mockResolvedValue({
      review: { status: 'none', note: null, reviewedBy: null, reviewedAt: null, submittedAt: null },
      files: [],
    }),
  },
}));

/** Opens a task's details, where its status, owner and delete are. */
const openDetails = async (title: string) => fireEvent.click(await screen.findByRole('button', { name: title }));

const members = [
  { id: 'u1', firstName: 'Bat', lastName: 'Erdene', isActive: true },
  { id: 'u2', firstName: 'Saran', lastName: 'Tuya', isActive: true },
];

describe('giving work to somebody', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.permissions = ['tasks:create', 'tasks:update'];
    mocks.user = undefined;
    localStorage.clear();
    mocks.getTasks.mockResolvedValue([
      { id: 't1', title: 'Label the racking', status: 'todo', priority: 'high', assigneeId: 'u1', projectId: 'p1' },
      { id: 't2', title: 'Sweep the dock', status: 'todo', priority: 'low' },
    ]);
    mocks.getProjects.mockResolvedValue([{ id: 'p1', name: 'Warehouse 5S', status: 'active', progress: 0 }]);
    mocks.getMembers.mockResolvedValue(members);
  });

  it('shows who each task is for, and which has nobody', async () => {
    renderPage();

    const [racking, dock] = await screen.findAllByTestId('task-card');
    await waitFor(() => expect(racking.textContent).toContain('Bat Erdene'));
    expect(racking.textContent).toContain('Warehouse 5S');
    expect(racking.textContent).toContain('High');
    expect(dock.textContent).toContain('Nobody on it');
  });

  it('creates a task for a person, and keeps the server’s copy', async () => {
    // Keeping the placeholder's local id sent the next change for a task
    // that did not exist.
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Audit the paint store', status: 'todo', priority: 'medium', assigneeId: 'u2' });
    mocks.updateTask.mockResolvedValue({ id: 'server-id', status: 'in_progress' });
    renderPage();
    await screen.findAllByTestId('task-card');
    await waitFor(() => expect(screen.getAllByRole('option', { name: 'Saran Tuya' }).length).toBeGreaterThan(0));

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Audit the paint store' } });
    fireEvent.change(screen.getByLabelText('For'), { target: { value: 'u2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));

    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ assigneeId: 'u2' })));

    await openDetails('Audit the paint store');
    fireEvent.change(await screen.findByLabelText('Status for Audit the paint store'), { target: { value: 'in_progress' } });
    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('server-id', { status: 'in_progress' }));
  });

  it('gives back what was typed when the server does not take it', async () => {
    // The form was emptied before the server had answered: whatever was typed went with one 502.
    mocks.createTask.mockRejectedValue({ response: { status: 502 } });
    renderPage();
    await screen.findAllByTestId('task-card');

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Audit the paint store' } });
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'Shelf by shelf, with photos' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));

    const form = await screen.findByRole('dialog');
    await waitFor(() => expect(within(form).getByRole('alert').textContent).toContain('Could not save the task.'));
    expect((within(form).getByLabelText('Task title') as HTMLInputElement).value).toBe('Audit the paint store');
    expect((within(form).getByLabelText('Details') as HTMLTextAreaElement).value).toBe('Shelf by shelf, with photos');

    // Sent again and taken, the form is done with.
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Audit the paint store', status: 'todo', priority: 'medium' });
    fireEvent.click(within(form).getByRole('button', { name: 'Add task' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await screen.findByRole('button', { name: 'Audit the paint store' })).toBeTruthy();
  });

  it('gives a quick title back too', async () => {
    mocks.createTask.mockRejectedValue(new Error('offline'));
    renderPage();
    await screen.findAllByTestId('task-card');

    fireEvent.change(screen.getByLabelText('New task title'), { target: { value: 'Order labels' } });
    fireEvent.submit(screen.getByTestId('quick-add'));

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect((screen.getByLabelText('New task title') as HTMLInputElement).value).toBe('Order labels');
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
    const before = who.value;

    fireEvent.change(who, { target: { value: 'u2' } });

    expect(await screen.findByText(/waiting for review/)).toBeTruthy();
    await waitFor(() => expect(who.value).toBe(before));
  });

  it('narrows the board to one person', async () => {
    renderPage();
    await screen.findAllByTestId('task-card');

    fireEvent.change(screen.getByLabelText('Show work for'), { target: { value: 'unassigned' } });

    const cards = screen.getAllByTestId('task-card');
    expect(cards).toHaveLength(1);
    expect(within(cards[0]).getByText('Sweep the dock')).toBeTruthy();
  });

  it('does not offer to give work out to somebody the server would refuse', async () => {
    mocks.permissions = ['tasks:update'];
    renderPage();
    await screen.findAllByTestId('task-card');

    expect(screen.queryByRole('button', { name: 'New task' })).toBeNull();
    expect(screen.queryByTestId('quick-add')).toBeNull();
    await openDetails('Label the racking');
    expect(screen.queryByLabelText('Who Label the racking is for')).toBeNull();
    // Moving one's own work along stays.
    expect(screen.getByLabelText('Status for Label the racking')).toBeTruthy();
  });

  it('opened from a project, shows only its work and files new work under it', async () => {
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Mark the walkways', status: 'todo', priority: 'medium', projectId: 'p1' });
    renderPage('/tasks?project=p1');

    await waitFor(() => expect(screen.getByTestId('project-filter').textContent).toContain('Warehouse 5S'));
    expect(screen.getAllByTestId('task-card')).toHaveLength(1);

    fireEvent.click(screen.getByRole('button', { name: 'New task' }));
    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Mark the walkways' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));

    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1' })));
  });

  it('opened from a day on the calendar, the new task is due that day', async () => {
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Order gloves', status: 'todo', priority: 'medium', dueDate: '2026-12-18' });
    renderPage('/tasks?due=2026-12-18');

    // The form is already open, the day filled in.
    expect(((await screen.findByLabelText('Due date')) as HTMLInputElement).value).toBe('2026-12-18');
    fireEvent.change(screen.getByLabelText('Task title'), { target: { value: 'Order gloves' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add task' }));

    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Order gloves', dueDate: '2026-12-18' })));
  });

  it('a day on the calendar opens nothing for somebody who may not give out work', async () => {
    mocks.permissions = ['tasks:update'];
    renderPage('/tasks?due=2026-12-18');

    await screen.findAllByTestId('task-card');
    expect(screen.queryByLabelText('Task title')).toBeNull();
  });

  it('shows every project again when the filter is lifted', async () => {
    renderPage('/tasks?project=p1');
    await waitFor(() => expect(screen.getAllByTestId('task-card')).toHaveLength(1));

    fireEvent.click(screen.getByRole('button', { name: 'Show every project' }));

    await waitFor(() => expect(screen.getAllByTestId('task-card')).toHaveLength(2));
    expect(screen.queryByTestId('project-filter')).toBeNull();
  });
});

/** A task raised by mistake can be taken back - by a manager, once asked. */
describe('taking back a task', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getTasks.mockResolvedValue([{ id: 't1', title: 'Label the racking twice', status: 'todo', priority: 'low' }]);
    mocks.getProjects.mockResolvedValue([]);
    mocks.getMembers.mockResolvedValue([]);
  });

  it('asks, then takes it off the board and the server', async () => {
    mocks.permissions = ['tasks:create', 'tasks:update', 'tasks:delete'];
    mocks.deleteTask.mockResolvedValue({ id: 't1', deleted: true });
    renderPage();

    await openDetails('Label the racking twice');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Label the racking twice' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    await waitFor(() => expect(mocks.deleteTask).toHaveBeenCalledWith('t1'));
    expect(screen.queryByText('Label the racking twice')).toBeNull();
  });

  it('puts it back when the server keeps it', async () => {
    mocks.permissions = ['tasks:delete'];
    mocks.deleteTask.mockRejectedValue(new Error('offline'));
    renderPage();

    await openDetails('Label the racking twice');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Label the racking twice' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('The task could not be deleted. Try again.')).toBeTruthy();
    expect(screen.getByText('Label the racking twice')).toBeTruthy();
  });

  it('offers nothing to somebody who may not', async () => {
    mocks.permissions = ['tasks:update'];
    renderPage();

    await openDetails('Label the racking twice');
    expect(screen.getByTestId('task-details')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete Label the racking twice' })).toBeNull();
  });
});

describe('working the board', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.permissions = ['tasks:create', 'tasks:update'];
    mocks.user = undefined;
    localStorage.clear();
    mocks.getTasks.mockResolvedValue([
      { id: 't1', title: 'Label the racking', status: 'todo', priority: 'high', assigneeId: 'u1', dueDate: '2026-12-01' },
      { id: 't2', title: 'Sweep the dock', status: 'todo', priority: 'low', dueDate: '2020-01-01' },
      { id: 't3', title: 'Paint the lines', status: 'done', priority: 'low' },
    ]);
    mocks.getProjects.mockResolvedValue([]);
    mocks.getMembers.mockResolvedValue(members);
  });

  it('adds a task from its title and Enter', async () => {
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Fix the door', status: 'todo', priority: 'medium' });
    renderPage();
    await screen.findAllByTestId('task-card');

    fireEvent.change(screen.getByLabelText('New task title'), { target: { value: 'Fix the door' } });
    fireEvent.submit(screen.getByTestId('quick-add'));

    await waitFor(() =>
      expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: 'Fix the door', status: 'todo' })),
    );
    expect((screen.getByLabelText('New task title') as HTMLInputElement).value).toBe('');
  });

  it('gives quick-added work to the person the board is narrowed to', async () => {
    mocks.createTask.mockResolvedValue({ id: 'server-id', title: 'Fix the door', status: 'todo', priority: 'medium' });
    renderPage();
    await waitFor(() => expect(screen.getAllByRole('option', { name: 'Saran Tuya' }).length).toBeGreaterThan(0));

    fireEvent.change(screen.getByLabelText('Show work for'), { target: { value: 'u2' } });
    fireEvent.change(screen.getByLabelText('New task title'), { target: { value: 'Fix the door' } });
    fireEvent.submit(screen.getByTestId('quick-add'));

    await waitFor(() => expect(mocks.createTask).toHaveBeenCalledWith(expect.objectContaining({ assigneeId: 'u2' })));
  });

  it('moves a card to the column it is dropped on', async () => {
    mocks.updateTask.mockResolvedValue(undefined);
    renderPage();
    const [card] = await screen.findAllByTestId('task-card');

    const carried = new Map<string, string>();
    const dataTransfer = {
      setData: (type: string, value: string) => carried.set(type, value),
      getData: (type: string) => carried.get(type) ?? '',
      effectAllowed: 'move',
    };
    fireEvent.dragStart(card, { dataTransfer });
    fireEvent.dragOver(screen.getByTestId('column-in_progress'), { dataTransfer });
    fireEvent.drop(screen.getByTestId('column-in_progress'), { dataTransfer });

    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('t1', { status: 'in_progress' }));
    expect(within(screen.getByTestId('column-in_progress')).getByText('Label the racking')).toBeTruthy();
  });

  it('reads as a list, late work first and finished work last, and ticks work off', async () => {
    mocks.updateTask.mockResolvedValue(undefined);
    renderPage();
    await screen.findAllByTestId('task-card');

    fireEvent.click(screen.getByRole('radio', { name: 'List' }));

    const rows = within(screen.getByTestId('task-list')).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining('Sweep the dock'),
      expect.stringContaining('Label the racking'),
      expect.stringContaining('Paint the lines'),
    ]);
    expect(rows[0].textContent).toContain('Late');

    fireEvent.click(screen.getByRole('button', { name: 'Sweep the dock done' }));
    await waitFor(() => expect(mocks.updateTask).toHaveBeenCalledWith('t2', { status: 'done' }));
  });

  it('remembers the list for next time', async () => {
    renderPage();
    await screen.findAllByTestId('task-card');
    fireEvent.click(screen.getByRole('radio', { name: 'List' }));

    expect(localStorage.getItem('tasks-view')).toBe('list');
  });

  it('opens on the person’s own work when they are given work rather than giving it', async () => {
    mocks.permissions = ['tasks:update'];
    mocks.user = { id: 'u1' };
    renderPage();

    const cards = await screen.findAllByTestId('task-card');
    expect(cards).toHaveLength(1);
    expect(cards[0].textContent).toContain('Label the racking');
  });
});
