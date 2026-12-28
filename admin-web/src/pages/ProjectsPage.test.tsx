/** Unit test for ProjectsPage.tsx: ProjectsPage. */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ProjectsPage from './ProjectsPage';

const serviceMocks = vi.hoisted(() => ({
  getProjects: vi.fn(),
  getTasks: vi.fn(),
  getTimeEntries: vi.fn(),
  getWorkLogs: vi.fn(),
  updateProject: vi.fn(),
  createProject: vi.fn(),
  deleteProject: vi.fn(),
}));

const auth = vi.hoisted(() => ({ permissions: ['projects:create', 'projects:update', 'projects:delete'] as string[] }));

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ hasPermission: (permission: string) => auth.permissions.includes(permission) }),
}));

vi.mock('../services/operations.service', () => ({
  operationsService: {
    getProjects: serviceMocks.getProjects,
    getTasks: serviceMocks.getTasks,
    getTimeEntries: serviceMocks.getTimeEntries,
    getWorkLogs: serviceMocks.getWorkLogs,
    updateProject: serviceMocks.updateProject,
    createProject: serviceMocks.createProject,
    deleteProject: serviceMocks.deleteProject,
  },
}));

const project = {
  id: 'p1',
  name: 'Operations rollout',
  description: 'Roll the platform out to the plant',
  status: 'active' as const,
  priority: 'high',
  progress: 62,
  dueDate: '2099-01-01',
};

const task = (over: Record<string, unknown>) => ({
  id: 't1',
  title: 'Task',
  projectId: 'p1',
  status: 'todo',
  priority: 'medium',
  ...over,
});

const renderPage = () =>
  render(
    <MemoryRouter>
      <ProjectsPage />
    </MemoryRouter>,
  );

describe('ProjectsPage', () => {
  beforeEach(() => {
    Object.values(serviceMocks).forEach((mock) => mock.mockReset());
    auth.permissions = ['projects:create', 'projects:update', 'projects:delete'];
    serviceMocks.getProjects.mockResolvedValue([project]);
    serviceMocks.getTasks.mockResolvedValue([]);
    serviceMocks.getTimeEntries.mockResolvedValue([]);
    serviceMocks.getWorkLogs.mockResolvedValue([]);
    serviceMocks.updateProject.mockResolvedValue(undefined);
  });

  it('shows the projects to somebody who may not read the hours', async () => {
    const refused = { response: { status: 403, data: { errorCode: 'ACCESS_DENIED' } } };
    serviceMocks.getTimeEntries.mockRejectedValue(refused);
    serviceMocks.getWorkLogs.mockRejectedValue(refused);

    renderPage();

    expect(await screen.findByText('Operations rollout')).toBeTruthy();
  });

  it('reports progress from the tasks rather than from the slider', async () => {
    // The slider said 62%. Two tasks, one done, says half — and the dashboard
    // used to report the slider as though it had been measured.
    serviceMocks.getTasks.mockResolvedValue([
      task({ id: 't1', status: 'done' }),
      task({ id: 't2', status: 'todo' }),
    ]);

    renderPage();

    expect(await screen.findByText('50%')).toBeTruthy();
    expect(screen.queryByText('62%')).toBeNull();
  });

  it('leads from a project to planning its work', async () => {
    renderPage();

    const [link] = await screen.findAllByRole('link', { name: 'Plan and assign its work' });
    expect(link.getAttribute('href')).toMatch(/^\/tasks\?project=/);
  });

  it('says where the number came from', async () => {
    serviceMocks.getTasks.mockResolvedValue([
      task({ id: 't1', status: 'done' }),
      task({ id: 't2', status: 'todo' }),
    ]);

    renderPage();

    expect(await screen.findByText(/1 of 2 tasks done/)).toBeTruthy();
  });

  it('takes the slider away once there are tasks to count', async () => {
    // Dragging a number over the top of real tasks is how a status report ends
    // up disagreeing with the task board.
    serviceMocks.getTasks.mockResolvedValue([task({ id: 't1', status: 'done' })]);

    renderPage();
    await screen.findByText('100%');

    expect(screen.queryByRole('slider')).toBeNull();
  });

  it('keeps the slider, labelled as an estimate, while there is nothing to count', async () => {
    renderPage();

    expect(await screen.findByText(/Typed estimate/)).toBeTruthy();
    expect(screen.getByRole('slider')).toBeTruthy();
    expect(screen.getByText('62%')).toBeTruthy();
  });

  it('counts the work that is late and the work nobody has', async () => {
    serviceMocks.getTasks.mockResolvedValue([
      task({ id: 't1', dueDate: '2000-01-01', assigneeId: 'u1' }),
      task({ id: 't2', status: 'done' }),
      task({ id: 't3' }),
    ]);

    renderPage();
    await screen.findByText(/1 of 3 tasks done/);

    expect(screen.getByText(/have nobody to do them/)).toBeTruthy();
  });

  it('adds up the hours people recorded against it', async () => {
    serviceMocks.getTasks.mockResolvedValue([task({ id: 't1', estimatedHours: 10 })]);
    serviceMocks.getTimeEntries.mockResolvedValue([
      { id: 'e1', projectId: 'p1', workDate: '2026-09-10', hours: 2 },
    ]);
    serviceMocks.getWorkLogs.mockResolvedValue([
      { id: 'l1', projectId: 'p1', logDate: '2026-09-10', summary: 'Work', hours: 3 },
    ]);

    renderPage();

    // Both places people record hours, against what the work was estimated at.
    expect(await screen.findByText('5.0')).toBeTruthy();
    expect(screen.getByText('/ 10.0')).toBeTruthy();
  });

  it('marks a project past its own due date as late', async () => {
    serviceMocks.getProjects.mockResolvedValue([{ ...project, dueDate: '2000-01-01' }]);

    renderPage();

    expect(await screen.findByText('late')).toBeTruthy();
  });

  it('does not call a finished project late', async () => {
    serviceMocks.getProjects.mockResolvedValue([
      { ...project, dueDate: '2000-01-01', status: 'completed' as const },
    ]);

    renderPage();
    // Finished projects are one filter away from the work going on.
    (await screen.findByRole('radio', { name: /Finished or cancelled/ })).click();
    await screen.findByText('Operations rollout');

    expect(screen.queryByText('late')).toBeNull();
  });

  it('still lists projects when nothing has been recorded against them', async () => {
    renderPage();

    await waitFor(() => expect(screen.getByText('Operations rollout')).toBeTruthy());
  });

  it('sends the slider once, where it was let go, and puts it back when that is not saved', async () => {
    serviceMocks.updateProject.mockRejectedValue(new Error('refused'));
    renderPage();
    const slider = (await screen.findByRole('slider')) as HTMLInputElement;

    fireEvent.change(slider, { target: { value: '70' } });
    fireEvent.change(slider, { target: { value: '80' } });
    expect(serviceMocks.updateProject).not.toHaveBeenCalled();
    fireEvent.pointerUp(slider);
    fireEvent.blur(slider);

    await waitFor(() => expect(slider.value).toBe('62'));
    expect(serviceMocks.updateProject.mock.calls).toEqual([['p1', { progress: 80 }]]);
  });

  it('puts the status back when the server does not take it', async () => {
    serviceMocks.updateProject.mockRejectedValue(new Error('refused'));
    renderPage();
    const status = (await screen.findByLabelText('Status of Operations rollout')) as HTMLSelectElement;

    fireEvent.change(status, { target: { value: 'completed' } });

    await waitFor(() => expect(serviceMocks.updateProject).toHaveBeenCalledWith('p1', { status: 'completed' }));
    await waitFor(() => expect((screen.getByLabelText('Status of Operations rollout') as HTMLSelectElement).value).toBe('active'));
  });

  it('keeps the new project’s form open, as it was typed, when it is not saved', async () => {
    serviceMocks.createProject.mockRejectedValue(new Error('refused'));
    renderPage();
    await screen.findByText('Operations rollout');

    fireEvent.click(screen.getAllByRole('button', { name: 'New project' })[0]);
    const dialog = screen.getByRole('dialog');
    const name = within(dialog).getByLabelText(/Project name/) as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Line 3' } });
    fireEvent.submit(name.form!);

    expect(await within(dialog).findByRole('alert')).toBeTruthy();
    expect(name.value).toBe('Line 3');
  });
});

describe('reading the list of projects', () => {
  beforeEach(() => {
    Object.values(serviceMocks).forEach((mock) => mock.mockReset());
    auth.permissions = ['projects:create', 'projects:update', 'projects:delete'];
    serviceMocks.getProjects.mockResolvedValue([
      { ...project, id: 'p-later', name: 'Later project', dueDate: '2099-06-01' },
      { ...project, id: 'p-late', name: 'Late project', dueDate: '2020-01-01' },
      { ...project, id: 'p-done', name: 'Finished project', status: 'completed' },
    ]);
    serviceMocks.getTasks.mockResolvedValue([]);
    serviceMocks.getTimeEntries.mockResolvedValue([]);
    serviceMocks.getWorkLogs.mockResolvedValue([]);
  });

  it('shows the work going on, late first, and the finished on request', async () => {
    renderPage();

    await screen.findByText('Late project');
    const names = screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent);
    expect(names).toEqual(['Late project', 'Later project']);

    screen.getByRole('radio', { name: /Finished or cancelled/ }).click();
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent)).toEqual(['Finished project']));
  });

  it('offers no new project, status change or delete to somebody who may not', async () => {
    auth.permissions = [];
    renderPage();

    await screen.findByText('Late project');
    expect(screen.queryByLabelText('Status of Late project')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete Late project' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'New project' })).toBeNull();
  });
});
