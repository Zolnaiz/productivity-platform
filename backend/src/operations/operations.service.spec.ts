/** Unit test for operations.service.ts: OperationsService organization scoping. */
import { todayIn } from './task-completion';
import { UnauthorizedException } from '@nestjs/common';
import { OperationsService } from './operations.service';
import { withLockedRow } from '../../test/support/locked-row';

const createRepository = () => ({
  find: jest.fn(),
  findOne: jest.fn(),
  create: jest.fn((value) => value),
  save: jest.fn((value) => Promise.resolve(value)),
  softRemove: jest.fn((value) => Promise.resolve(value)),
  // Removing a plan is scoped in the delete itself rather than by reading the
  // row and checking, so the mock has to answer one.
  delete: jest.fn(async () => ({ affected: 1 })),
});

const createService = (allowPublicOperations = false) => {
  const configService = {
    get: jest.fn((key: string) => {
      if (key === 'ALLOW_PUBLIC_OPERATIONS') {
        return allowPublicOperations;
      }

      return undefined;
    }),
  };

  const repositories = {
    projects: createRepository(),
    tasks: createRepository(),
    workLogs: createRepository(),
    timeEntries: createRepository(),
    auditTemplates: createRepository(),
    auditRuns: createRepository(),
    assessmentTemplates: createRepository(),
    assessmentResponses: createRepository(),
    expenses: createRepository(),
    dailyGoals: createRepository(),
    fiveSLayouts: withLockedRow(createRepository()),
    departments: createRepository(),
    guidelines: withLockedRow(createRepository()),
    layoutVersions: createRepository(),
    // The people work can be given to: one colleague in org-1 unless a test
    // says otherwise.
    users: {
      findOne: jest.fn(async ({ where }: { where: { id: string; organizationId: string } }) =>
        where.organizationId === 'org-1' && ['u1', 'u2', 'u3'].includes(where.id) ? { id: where.id } : null,
      ),
    },
  };

  const notifications = { notify: jest.fn(async () => null) };

  const service = new OperationsService(
    configService as any,
    repositories.projects as any,
    repositories.tasks as any,
    repositories.workLogs as any,
    repositories.timeEntries as any,
    repositories.auditTemplates as any,
    repositories.auditRuns as any,
    repositories.assessmentTemplates as any,
    repositories.assessmentResponses as any,
    repositories.expenses as any,
    repositories.dailyGoals as any,
    repositories.fiveSLayouts as any,
    repositories.departments as any,
    repositories.guidelines as any,
    repositories.layoutVersions as any,
    // Raising work now tells whoever it was given to; the spy is what lets a
    // test say who was told.
    notifications as any,
    repositories.users as any,
  );

  return { service, repositories, notifications };
};

describe('OperationsService organization scoping', () => {
  it('scopes project reads to the current user organization', async () => {
    const { service, repositories } = createService();
    repositories.projects.find.mockResolvedValue([]);

    await service.findProjects({ id: 'user-1', organizationId: 'org-1' });

    expect(repositories.projects.find).toHaveBeenCalledWith({
      where: { organizationId: 'org-1' },
      order: { createdAt: 'DESC' },
    });
  });

  it('sends a project with the progress its tasks show, so no screen can show another figure', async () => {
    const { service, repositories } = createService();
    repositories.projects.find.mockResolvedValue([
      { id: 'finished', progress: 0 },
      { id: 'no-tasks', progress: 35 },
    ]);
    repositories.tasks.find.mockResolvedValue([
      { projectId: 'finished', status: 'done' },
      { projectId: 'finished', status: 'done' },
    ]);

    const projects = await service.findProjects({ id: 'user-1', organizationId: 'org-1' });

    expect(projects).toEqual([
      { id: 'finished', progress: 100 },
      { id: 'no-tasks', progress: 35 },
    ]);
    expect(repositories.tasks.find).toHaveBeenCalledWith({
      where: { organizationId: 'org-1' },
      select: ['id', 'projectId', 'status'],
    });
  });

  it('uses the authenticated organization when create payload includes another organization', async () => {
    const { service, repositories } = createService();

    await service.createProject(
      {
        name: 'Scoped project',
        organizationId: 'org-from-payload',
      } as any,
      { id: 'user-1', organizationId: 'org-from-user' },
    );

    expect(repositories.projects.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Scoped project',
        organizationId: 'org-from-user',
        ownerId: 'user-1',
      }),
    );
    expect(repositories.projects.save).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-from-user',
      }),
    );
  });

  it('rejects reads without organization context when public operations are disabled', () => {
    const { service } = createService(false);

    expect(() => service.findProjects({ id: 'user-1' })).toThrow(UnauthorizedException);
  });

  it('rejects create payload organization when authenticated context has no organization', async () => {
    const { service } = createService(false);

    await expect(
      service.createProject(
        {
          name: 'Payload scoped project',
          organizationId: 'org-from-payload',
        } as any,
        { id: 'user-1' },
      ),
    ).rejects.toThrow(UnauthorizedException);
  });

  it('allows unscoped reads only when public operations are explicitly enabled', async () => {
    const { service, repositories } = createService(true);
    repositories.projects.find.mockResolvedValue([]);

    await service.findProjects(undefined as any);

    expect(repositories.projects.find).toHaveBeenCalledWith({
      where: {},
      order: { createdAt: 'DESC' },
    });
  });

  it('scopes task updates before saving changes', async () => {
    const { service, repositories } = createService();
    const existingTask = {
      id: 'task-1',
      organizationId: 'org-1',
      title: 'Old title',
      status: 'todo',
    };
    repositories.tasks.findOne.mockResolvedValue(existingTask);

    await service.updateTask('task-1', { title: 'New title' } as any, {
      id: 'user-1',
      organizationId: 'org-1',
    });

    expect(repositories.tasks.findOne).toHaveBeenCalledWith({
      where: {
        id: 'task-1',
        organizationId: 'org-1',
      },
    });
    expect(repositories.tasks.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'task-1',
        organizationId: 'org-1',
        title: 'New title',
      }),
    );
  });

  it('does not allow update payloads to move entities between organizations', async () => {
    const { service, repositories } = createService();
    const existingProject = {
      id: 'project-1',
      organizationId: 'org-1',
      name: 'Original project',
    };
    repositories.projects.findOne.mockResolvedValue(existingProject);

    await service.updateProject(
      'project-1',
      {
        name: 'Renamed project',
        organizationId: 'org-2',
      } as any,
      { id: 'user-1', organizationId: 'org-1' },
    );

    expect(repositories.projects.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'project-1',
        name: 'Renamed project',
        organizationId: 'org-1',
      }),
    );
  });

  it('soft deletes scoped projects', async () => {
    const { service, repositories } = createService();
    const existingProject = {
      id: 'project-1',
      organizationId: 'org-1',
      name: 'Project to delete',
    };
    repositories.projects.findOne.mockResolvedValue(existingProject);
    const result = await service.removeProject('project-1', {
      id: 'user-1',
      organizationId: 'org-1',
    });

    expect(repositories.projects.findOne).toHaveBeenCalledWith({
      where: {
        id: 'project-1',
        organizationId: 'org-1',
      },
    });
    expect(repositories.projects.softRemove).toHaveBeenCalledWith(existingProject);
    expect(result).toEqual({ id: 'project-1', deleted: true });
  });

  it('scopes daily goals to the current user and organization', async () => {
    const { service, repositories } = createService();
    repositories.dailyGoals.find.mockResolvedValue([]);

    await service.findDailyGoals({ id: 'user-1', organizationId: 'org-1' });

    expect(repositories.dailyGoals.find).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-1',
        userId: 'user-1',
      },
      order: { date: 'DESC', createdAt: 'DESC' },
    });
  });

  it('uses current user scope when creating daily goals', async () => {
    const { service, repositories } = createService();

    await service.createDailyGoal(
      {
        title: 'Finish goal wall',
        organizationId: 'payload-org',
        userId: 'payload-user',
        completed: true,
      } as any,
      { id: 'user-1', organizationId: 'org-1' },
    );

    expect(repositories.dailyGoals.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Finish goal wall',
        organizationId: 'org-1',
        userId: 'user-1',
        completed: true,
      }),
    );
  });

  it('does not allow daily goal updates to move organization or user scope', async () => {
    const { service, repositories } = createService();
    const existingGoal = {
      id: 'goal-1',
      organizationId: 'org-1',
      userId: 'user-1',
      title: 'Old goal',
      completed: false,
    };
    repositories.dailyGoals.findOne.mockResolvedValue(existingGoal);

    await service.updateDailyGoal(
      'goal-1',
      {
        title: 'Updated goal',
        organizationId: 'org-2',
        userId: 'user-2',
        completed: true,
      } as any,
      { id: 'user-1', organizationId: 'org-1' },
    );

    expect(repositories.dailyGoals.findOne).toHaveBeenCalledWith({
      where: {
        id: 'goal-1',
        organizationId: 'org-1',
        userId: 'user-1',
      },
    });
    expect(repositories.dailyGoals.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'goal-1',
        organizationId: 'org-1',
        userId: 'user-1',
        title: 'Updated goal',
        completed: true,
      }),
    );
  });

  describe('raising work', () => {
    it('tells whoever it was given to', async () => {
      // The scheduler raised audits and red-tag decisions and told nobody, so
      // work was discovered rather than delivered — usually late.
      const { service, repositories, notifications } = createService();
      repositories.tasks.findOne.mockResolvedValue(undefined);
      repositories.tasks.create.mockImplementation((value: any) => ({ id: 'task-1', ...value }));
      repositories.tasks.save.mockImplementation(async (value: any) => value);

      await service.createTask(
        { title: 'Tier 1 5S audit due: A01', assigneeId: 'u2', dueDate: '2026-09-20' } as never,
        { id: 'scheduler', organizationId: 'org-1' },
      );

      expect(notifications.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'u2',
          title: 'Tier 1 5S audit due: A01',
          sourceType: 'work_task',
          sourceId: 'task-1',
          // The due date as a part, so the inbox words it; the sentence is for email.
          bodyKey: 'raised.dueOn',
          bodyParams: { date: '2026-09-20' },
        }),
      );
    });

    it('does not tell somebody what they just did themselves', async () => {
      // "You have a new task" to the person who typed it is how an inbox
      // becomes something people stop reading.
      const { service, repositories, notifications } = createService();
      repositories.tasks.findOne.mockResolvedValue(undefined);
      repositories.tasks.create.mockImplementation((value: any) => ({ id: 'task-1', ...value }));
      repositories.tasks.save.mockImplementation(async (value: any) => value);

      await service.createTask(
        { title: 'Write the standard', assigneeId: 'u1' } as never,
        { id: 'u1', organizationId: 'org-1' },
      );

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it('tells nobody about work nobody has', async () => {
      const { service, repositories, notifications } = createService();
      repositories.tasks.findOne.mockResolvedValue(undefined);
      repositories.tasks.create.mockImplementation((value: any) => ({ id: 'task-1', ...value }));
      repositories.tasks.save.mockImplementation(async (value: any) => value);

      await service.createTask({ title: 'Unassigned work' } as never, { id: 'u1', organizationId: 'org-1' });

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it('says nothing again when the task already existed', async () => {
      // The scheduler re-raises the same due audit every morning until it is
      // done; the dedupe returns the open task, and telling has to stop there.
      const { service, repositories, notifications } = createService();
      repositories.tasks.findOne.mockResolvedValue({ id: 'task-1', title: 'Already raised' });

      await service.createTask(
        { title: 'Already raised', assigneeId: 'u2', sourceType: 'audit_run', sourceId: 'zone-1' } as never,
        { organizationId: 'org-1' },
      );

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it('still raises the work when telling somebody fails', async () => {
      // The task is the work. It must survive the telling failing.
      const { service, repositories, notifications } = createService();
      repositories.tasks.findOne.mockResolvedValue(undefined);
      repositories.tasks.create.mockImplementation((value: any) => ({ id: 'task-1', ...value }));
      repositories.tasks.save.mockImplementation(async (value: any) => value);
      notifications.notify.mockRejectedValueOnce(new Error('inbox on fire'));

      const task = await service.createTask(
        { title: 'Tier 1 5S audit due: A01', assigneeId: 'u2' } as never,
        { id: 'scheduler', organizationId: 'org-1' },
      );

      expect(task).toMatchObject({ id: 'task-1' });
    });
  });

  describe('filing work under a project', () => {
    // The project id comes from the client: only one of the caller's own organization's projects is accepted.
    const ownProject = ({ where }: { where: { id: string; organizationId: string } }) =>
      Promise.resolve(where.id === 'p1' && where.organizationId === 'org-1' ? { id: 'p1' } : null);

    it('refuses to raise a task under another organization’s project', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue(undefined);
      repositories.projects.findOne.mockImplementation(ownProject);

      await expect(
        service.createTask({ title: 'Secret plans', projectId: 'foreign' } as never, { id: 'm1', organizationId: 'org-1' }),
      ).rejects.toMatchObject({ response: { errorCode: 'RESOURCE_NOT_FOUND' } });
      expect(repositories.tasks.save).not.toHaveBeenCalled();
    });

    it('raises it under one of its own', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue(undefined);
      repositories.projects.findOne.mockImplementation(ownProject);

      await service.createTask({ title: 'Clear the dock', projectId: 'p1' } as never, { id: 'm1', organizationId: 'org-1' });

      expect(repositories.tasks.save).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1' }));
    });

    it('refuses to move a task under another organization’s project', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ id: 't1', organizationId: 'org-1', status: 'todo', assigneeId: 'u1' });
      repositories.projects.findOne.mockImplementation(ownProject);

      await expect(
        service.updateTask('t1', { projectId: 'foreign' } as never, { id: 'm1', role: 'manager', organizationId: 'org-1' }),
      ).rejects.toMatchObject({ response: { errorCode: 'RESOURCE_NOT_FOUND' } });
      expect(repositories.tasks.save).not.toHaveBeenCalled();
    });

    it('reads the task’s project within its organization when it changes status', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ id: 't1', organizationId: 'org-1', status: 'todo', projectId: 'p1' });
      repositories.tasks.save.mockImplementation(async (value: any) => value);
      repositories.projects.findOne.mockImplementation(ownProject);

      await service.updateTask('t1', { status: 'in_progress' } as never, { id: 'm1', role: 'manager', organizationId: 'org-1' });

      expect(repositories.projects.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'p1', organizationId: 'org-1' } }),
      );
    });
  });

  describe('giving work to somebody', () => {
    it('refuses a person from another organization', async () => {
      // They would otherwise be told, and emailed, the task's title.
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue(undefined);

      await expect(
        service.createTask({ title: 'Secret plans', assigneeId: 'stranger' } as never, { id: 'm1', organizationId: 'org-1' }),
      ).rejects.toBeDefined();
      expect(repositories.tasks.save).not.toHaveBeenCalled();
    });

    it('still raises the scheduler’s work when the person it names cannot be found', async () => {
      // A zone owner who has left; refusing would drop the audit entirely.
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue(undefined);
      repositories.tasks.create.mockImplementation((value: any) => value);

      await service.createTask({ title: 'Tier 1 5S audit due: A01', assigneeId: 'gone' } as never, { organizationId: 'org-1' });

      expect(repositories.tasks.save).toHaveBeenCalledWith(expect.objectContaining({ assigneeId: undefined }));
    });

    it('refuses to hand an existing task to somebody outside the organization', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ id: 't1', organizationId: 'org-1', status: 'todo', assigneeId: 'u1' });

      await expect(
        service.updateTask('t1', { assigneeId: 'stranger' } as never, { id: 'm1', role: 'manager', organizationId: 'org-1' }),
      ).rejects.toBeDefined();
    });

    it('tells the new person when work changes hands', async () => {
      const { service, repositories, notifications } = createService();
      repositories.tasks.findOne.mockResolvedValue({ id: 't1', organizationId: 'org-1', title: 'Clear the aisle', status: 'todo', assigneeId: 'u1' });
      repositories.tasks.save.mockImplementation(async (value: any) => value);

      await service.updateTask('t1', { assigneeId: 'u2' } as never, { id: 'm1', role: 'manager', organizationId: 'org-1' });

      expect(notifications.notify).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u2', sourceId: 't1' }));
    });

    it('does not announce the work again when only something else changed', async () => {
      const { service, repositories, notifications } = createService();
      repositories.tasks.findOne.mockResolvedValue({ id: 't1', organizationId: 'org-1', title: 'Clear the aisle', status: 'todo', assigneeId: 'u1' });
      repositories.tasks.save.mockImplementation(async (value: any) => value);

      await service.updateTask('t1', { dueDate: '2026-10-01' } as never, { id: 'm1', role: 'manager', organizationId: 'org-1' });

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it('forgets the server’s wording of a title somebody rewrote', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({
        id: 't1',
        organizationId: 'org-1',
        status: 'todo',
        title: 'Supervisor 5S audit due: A02 - Storage',
        titleKey: 'raised.tierAuditDue',
        titleParams: { layer: 'Supervisor', place: 'A02 - Storage' },
        description: 'Layer: tier 2 (Supervisor)',
        descriptionKey: 'raised.tierAuditDueBody.weekly',
        descriptionParams: { tier: 2 },
      });
      repositories.tasks.save.mockImplementation(async (value: any) => value);

      const saved = await service.updateTask('t1', { title: 'Storage check, with the new racking' } as never, {
        id: 'm1',
        role: 'manager',
        organizationId: 'org-1',
      });

      expect(saved).toMatchObject({ title: 'Storage check, with the new racking', titleKey: null, titleParams: {} });
      // The description was not touched, so its wording stands.
      expect(saved).toMatchObject({ descriptionKey: 'raised.tierAuditDueBody.weekly' });
    });

    it('keeps the wording of text that comes back unchanged', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({
        id: 't1',
        organizationId: 'org-1',
        status: 'todo',
        title: '5S follow-up: A02',
        titleKey: 'raised.auditFollowUp',
        description: 'The audit scored 60%.',
        descriptionKey: 'raised.auditFollowUpBody',
      });
      repositories.tasks.save.mockImplementation(async (value: any) => value);

      const saved = await service.updateTask('t1', { title: '5S follow-up: A02', description: 'Parts on the floor' } as never, {
        id: 'm1',
        role: 'manager',
        organizationId: 'org-1',
      });

      expect(saved).toMatchObject({ titleKey: 'raised.auditFollowUp', descriptionKey: null });
    });

    it('hands a finished improvement to management review', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({
        id: 't1',
        organizationId: 'org-1',
        status: 'in_progress',
        sourceType: 'five_s_improvement',
        sourceId: 'imp-1',
      });
      repositories.tasks.save.mockImplementation(async (value: any) => value);
      repositories.guidelines.findOne.mockResolvedValue({
        organizationId: 'org-1',
        records: {
          improvements: [
            { id: 'imp-1', area: 'Stores', status: 'in_progress' },
            { id: 'imp-2', area: 'Line 2', status: 'open' },
          ],
        },
      });

      await service.updateTask('t1', { status: 'done' } as never, { id: 'm1', role: 'manager', organizationId: 'org-1' });

      const saved = repositories.guidelines.save.mock.calls[0][0];
      expect(saved.records.improvements).toEqual([
        { id: 'imp-1', area: 'Stores', status: 'management_review' },
        // Only the record the task was raised from.
        { id: 'imp-2', area: 'Line 2', status: 'open' },
      ]);
    });

    it('leaves an improvement management already closed', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({
        id: 't1',
        organizationId: 'org-1',
        status: 'review',
        sourceType: 'five_s_improvement',
        sourceId: 'imp-1',
      });
      repositories.tasks.save.mockImplementation(async (value: any) => value);
      repositories.guidelines.findOne.mockResolvedValue({
        organizationId: 'org-1',
        records: { improvements: [{ id: 'imp-1', status: 'closed' }] },
      });

      await service.updateTask('t1', { status: 'done' } as never, { id: 'm1', role: 'manager', organizationId: 'org-1' });

      expect(repositories.guidelines.save).not.toHaveBeenCalled();
    });

    it('takes back a task raised by mistake, within the organization only', async () => {
      const { service, repositories } = createService();
      (repositories.tasks as any).softRemove = jest.fn(async (value: unknown) => value);
      repositories.tasks.findOne.mockResolvedValue({ id: 't1', organizationId: 'org-1', status: 'todo' });

      await expect(service.removeTask('t1', { id: 'm1', role: 'manager', organizationId: 'org-1' })).resolves.toEqual({
        id: 't1',
        deleted: true,
      });
      expect(repositories.tasks.findOne).toHaveBeenCalledWith({ where: { id: 't1', organizationId: 'org-1' } });
      expect((repositories.tasks as any).softRemove).toHaveBeenCalledWith(expect.objectContaining({ id: 't1' }));
    });

    it('records the person signed in as whoever submitted an expense', async () => {
      // The web sent "Demo Owner" for everybody, and the monthly report finds
      // a person's own expenses by this id.
      const { service, repositories } = createService();
      repositories.expenses.create.mockImplementation((value: any) => value);
      repositories.expenses.save.mockImplementation(async (value: any) => value);

      const saved = await service.createExpense({ title: 'Gloves', amount: 1000, submittedBy: 'Demo Owner' } as never, {
        id: 'u7',
        role: 'user',
        organizationId: 'org-1',
      });

      expect(saved).toMatchObject({ submittedBy: 'u7', organizationId: 'org-1' });
    });

    it('starts an expense as submitted or draft, whatever status was sent', async () => {
      // An expense created as "approved" counted in the month's approved total with no manager seeing it.
      const { service, repositories } = createService();
      repositories.expenses.create.mockImplementation((value: any) => value);
      repositories.expenses.save.mockImplementation(async (value: any) => value);
      const employee = { id: 'u7', role: 'user', organizationId: 'org-1' };

      await expect(service.createExpense({ title: 'Gloves', status: 'approved' } as never, employee)).resolves.toMatchObject({
        status: 'submitted',
      });
      await expect(service.createExpense({ title: 'Gloves', status: 'draft' } as never, employee)).resolves.toMatchObject({
        status: 'draft',
      });
    });

    it("lets a manager decide another person's expense but not their own", async () => {
      const { service, repositories } = createService();
      const manager = { id: 'm1', role: 'manager', organizationId: 'org-1' };
      repositories.expenses.save.mockImplementation(async (value: any) => value);

      repositories.expenses.findOne.mockResolvedValue({ id: 'e1', organizationId: 'org-1', status: 'submitted', submittedBy: 'u7' });
      await expect(service.updateExpense('e1', { status: 'approved' } as never, manager)).resolves.toMatchObject({
        status: 'approved',
      });

      repositories.expenses.findOne.mockResolvedValue({ id: 'e2', organizationId: 'org-1', status: 'submitted', submittedBy: 'm1' });
      await expect(service.updateExpense('e2', { status: 'approved' } as never, manager)).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'SELF_REVIEW' }),
      });
      await expect(service.updateExpense('e2', { status: 'rejected' } as never, manager)).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'SELF_REVIEW' }),
      });
      // Correcting one's own claim is not deciding it.
      await expect(service.updateExpense('e2', { amount: 1200 } as never, manager)).resolves.toMatchObject({ amount: 1200 });
    });

    it('keeps who submitted an expense, so a manager cannot hand their own claim to somebody and approve it', async () => {
      const { service, repositories } = createService();
      const manager = { id: 'm1', role: 'manager', organizationId: 'org-1' };
      const own = { id: 'e3', organizationId: 'org-1', status: 'submitted', submittedBy: 'm1' };
      repositories.expenses.findOne.mockImplementation(async () => own);
      repositories.expenses.save.mockImplementation(async (value: any) => value);

      await expect(service.updateExpense('e3', { submittedBy: 'u7', amount: 900 } as never, manager)).resolves.toMatchObject({
        submittedBy: 'm1',
        amount: 900,
      });
      await expect(service.updateExpense('e3', { status: 'approved' } as never, manager)).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'SELF_REVIEW' }),
      });
    });

    it('sends an approved expense back for a decision when what it claims changes', async () => {
      // Approved at 10, the claim could otherwise be raised to any sum and stay
      // in the month's approved total without anybody agreeing to the new one.
      const { service, repositories } = createService();
      const manager = { id: 'm1', role: 'manager', organizationId: 'org-1' };
      const approved = () => ({ id: 'e4', organizationId: 'org-1', status: 'approved', submittedBy: 'm1', amount: 10 });
      repositories.expenses.save.mockImplementation(async (value: any) => value);

      repositories.expenses.findOne.mockResolvedValueOnce(approved());
      await expect(service.updateExpense('e4', { amount: 10000 } as never, manager)).resolves.toMatchObject({
        amount: 10000,
        status: 'submitted',
      });

      // A note, or the same amount sent again, leaves the decision standing.
      repositories.expenses.findOne.mockResolvedValueOnce(approved());
      await expect(service.updateExpense('e4', { amount: 10, note: 'receipt' } as never, manager)).resolves.toMatchObject({
        status: 'approved',
      });

      // Another manager correcting the figure while deciding decides the new one.
      repositories.expenses.findOne.mockResolvedValueOnce(approved());
      await expect(
        service.updateExpense('e4', { amount: 12, status: 'rejected' } as never, { ...manager, id: 'm2' }),
      ).resolves.toMatchObject({ amount: 12, status: 'rejected' });
    });

    it('keeps a task with its author while their documents wait for review', async () => {
      // Handed on mid-review, the author would no longer be the assignee the
      // review refuses, and could approve their own documents.
      const { service, repositories } = createService();
      const manager = { id: 'm1', role: 'manager', organizationId: 'org-1' };
      repositories.tasks.findOne.mockResolvedValue({
        id: 't1',
        organizationId: 'org-1',
        status: 'review',
        assigneeId: 'm1',
        reviewStatus: 'submitted',
      });

      await expect(service.updateTask('t1', { assigneeId: 'u7' } as never, manager)).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'DELIVERABLE_LOCKED' }),
      });
      await expect(service.updateTask('t1', { assigneeId: null } as never, manager)).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'DELIVERABLE_LOCKED' }),
      });
      // Any other edit is not a hand-over.
      await expect(service.updateTask('t1', { priority: 'high' } as never, manager)).resolves.toBeDefined();
    });

    it('can take work off somebody', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ id: 't1', organizationId: 'org-1', status: 'todo', assigneeId: 'u1' });

      await service.updateTask('t1', { assigneeId: null } as never, { id: 'm1', role: 'manager', organizationId: 'org-1' });

      expect(repositories.tasks.save).toHaveBeenCalledWith(expect.objectContaining({ assigneeId: null }));
    });
  });

  describe('when a task was finished', () => {
    it('is stamped by the server when the task is moved to done', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ id: 't1', organizationId: 'org-1', status: 'review' });

      await service.updateTask('t1', { status: 'done' } as never, { id: 'u1', organizationId: 'org-1' });

      expect(repositories.tasks.save).toHaveBeenCalledWith(expect.objectContaining({ completedAt: expect.any(Date) }));
    });

    it('cannot be backdated by the person finishing it', async () => {
      // A month's figures are only as honest as the dates under them.
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ id: 't1', organizationId: 'org-1', status: 'review' });

      await service.updateTask('t1', { status: 'done', completedAt: '2026-01-01' } as never, {
        id: 'u1',
        organizationId: 'org-1',
      });

      const saved = repositories.tasks.save.mock.calls[0][0];
      expect(saved.completedAt).toBeInstanceOf(Date);
      expect(saved.completedAt.toISOString().slice(0, 7)).not.toBe('2026-01');
    });

    it('is cleared when the task is reopened', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({
        id: 't1',
        organizationId: 'org-1',
        status: 'done',
        completedAt: new Date('2026-03-02'),
      });

      await service.updateTask('t1', { status: 'in_progress' } as never, { id: 'u1', organizationId: 'org-1' });

      expect(repositories.tasks.save).toHaveBeenCalledWith(expect.objectContaining({ completedAt: null }));
    });

    it('is stamped on a task that is created already done', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue(undefined);
      repositories.tasks.create.mockImplementation((value: any) => ({ id: 't1', ...value }));
      repositories.tasks.save.mockImplementation(async (value: any) => value);

      const task = await service.createTask(
        { title: 'Recorded after the fact', status: 'done', completedAt: '2020-01-01' } as never,
        { id: 'u1', organizationId: 'org-1' },
      );

      expect((task as { completedAt: Date }).completedAt).toBeInstanceOf(Date);
    });
  });

  describe('signing off a 5S fix', () => {
    const doneFix = { id: 't1', organizationId: 'org-1', sourceType: 'audit_run', status: 'done', assigneeId: 'u1' };

    it('records the manager and the moment', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ ...doneFix });
      repositories.tasks.save.mockImplementation(async (value: any) => value);
      const at = new Date('2026-03-06T03:00:00Z');

      const saved = await service.signOffFix('t1', { id: 'm1', role: 'manager', organizationId: 'org-1' }, at);

      expect(saved).toMatchObject({ fixSignedOffBy: 'm1', fixSignedOffAt: at });
    });

    it('is refused to whoever did the fix, even a manager', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ ...doneFix, assigneeId: 'm1' });

      await expect(service.signOffFix('t1', { id: 'm1', role: 'manager', organizationId: 'org-1' })).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'ACCESS_DENIED' }),
      });
      expect(repositories.tasks.save).not.toHaveBeenCalled();
    });

    it('is refused for work that is not an audit fix', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ ...doneFix, sourceType: 'red_tag' });

      await expect(service.signOffFix('t1', { id: 'm1', role: 'manager', organizationId: 'org-1' })).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'FIX_NOT_DONE' }),
      });
    });

    it('cannot be written through an ordinary edit', async () => {
      const { service, repositories } = createService();
      repositories.tasks.findOne.mockResolvedValue({ ...doneFix });

      await service.updateTask('t1', { fixSignedOffBy: 'me', fixSignedOffAt: new Date() } as never, {
        id: 'm1',
        role: 'manager',
        organizationId: 'org-1',
      });

      expect(repositories.tasks.save.mock.calls[0][0].fixSignedOffBy).toBeUndefined();
    });
  });

  describe('the monthly report', () => {
    const month = '2026-09';

    /** Every repository the report reads, empty unless a test fills it. */
    const emptyMonth = (repositories: Record<string, any>, over: Record<string, any[]> = {}) => {
      [
        'projects',
        'tasks',
        'workLogs',
        'timeEntries',
        'auditRuns',
        'assessmentResponses',
        'expenses',
        'dailyGoals',
      ].forEach((name) => repositories[name].find.mockResolvedValue(over[name] ?? []));
    };

    it('says what each person did, not only what the organization did', async () => {
      // The totals are for a board paper; the conversation a manager actually
      // has is with one person about their month.
      const { service, repositories } = createService();
      emptyMonth(repositories, {
        tasks: [
          { id: 't1', assigneeId: 'u1', status: 'done', dueDate: '2026-09-04' },
          { id: 't2', assigneeId: 'u1', status: 'todo', dueDate: '2026-09-20' },
          { id: 't3', assigneeId: 'u2', status: 'done', dueDate: '2026-09-11' },
        ],
        timeEntries: [{ id: 'e1', userId: 'u1', workDate: '2026-09-03', hours: 6 }],
        workLogs: [{ id: 'l1', userId: 'u1', logDate: '2026-09-03', hours: 2 }],
        auditRuns: [{ id: 'a1', auditorId: 'u2', createdAt: new Date('2026-09-09') }],
      });

      const report = await service.monthlyReport({ id: 'u1', organizationId: 'org-1' }, month);

      expect(report.people).toEqual([
        expect.objectContaining({ userId: 'u1', completedTasks: 1, assignedTasks: 2, hours: 8, workLogs: 1 }),
        expect.objectContaining({ userId: 'u2', completedTasks: 1, auditRuns: 1 }),
      ]);
    });

    it('counts project progress from the tasks rather than the slider', async () => {
      // This used to average `project.progress`, a figure somebody dragged,
      // and report it as the organization's progress for the month.
      const { service, repositories } = createService();
      emptyMonth(repositories, {
        projects: [{ id: 'p1', progress: 90 }],
        tasks: [
          { id: 't1', projectId: 'p1', status: 'done', dueDate: '2026-09-04' },
          { id: 't2', projectId: 'p1', status: 'todo', dueDate: '2026-09-20' },
          { id: 't3', projectId: 'p1', status: 'todo', dueDate: '2026-09-21' },
          { id: 't4', projectId: 'p1', status: 'todo', dueDate: '2026-09-22' },
        ],
      });

      const report = await service.monthlyReport({ id: 'u1', organizationId: 'org-1' }, month);

      expect(report.kpis.averageProjectProgress).toBe(25);
    });

    it('leaves the typed figure standing for a project with no tasks to count', async () => {
      const { service, repositories } = createService();
      emptyMonth(repositories, { projects: [{ id: 'p1', progress: 40 }] });

      const report = await service.monthlyReport({ id: 'u1', organizationId: 'org-1' }, month);

      expect(report.kpis.averageProjectProgress).toBe(40);
    });

    it('leaves work nobody is recorded against out of everyone\u2019s month', async () => {
      const { service, repositories } = createService();
      emptyMonth(repositories, {
        tasks: [{ id: 't1', status: 'done', dueDate: '2026-09-04' }],
        timeEntries: [{ id: 'e1', workDate: '2026-09-03', hours: 6 }],
      });

      const report = await service.monthlyReport({ id: 'u1', organizationId: 'org-1' }, month);

      expect(report.people).toEqual([]);
      expect(report.totals.completedTasks).toBe(1);
    });

    it('reports the month asked for, not the month it is read in', async () => {
      const { service, repositories } = createService();
      emptyMonth(repositories, {
        tasks: [
          { id: 't1', assigneeId: 'u1', status: 'done', dueDate: '2026-09-04' },
          { id: 't2', assigneeId: 'u1', status: 'done', dueDate: '2026-08-04' },
        ],
      });

      const report = await service.monthlyReport({ id: 'u1', organizationId: 'org-1' }, '2026-08');

      expect(report.period).toBe('2026-08');
      expect(report.people[0]).toMatchObject({ userId: 'u1', completedTasks: 1 });
    });
  });

  describe('raising a red tag from the floor', () => {
    const planWithZone = () => ({
      id: 'l1',
      organizationId: 'org-1',
      zones: [
        { id: 'z1', code: 'A01', redTags: [], redTagCount: 0 },
        { id: 'z2', code: 'A02', redTags: [], redTagCount: 0 },
      ],
    });

    const raise = (service: any, repositories: any, title = 'Unowned pallet') => {
      repositories.fiveSLayouts.findOne.mockResolvedValue(planWithZone());

      return service.addRedTag('l1', 'z1', { title, disposition: 'Find the owner' }, {
        id: 'u3',
        organizationId: 'org-1',
      });
    };

    it('appends the tag to the zone it was raised on', async () => {
      const { service, repositories } = createService();

      await raise(service, repositories);

      const saved = repositories.fiveSLayouts.save.mock.calls[0][0];
      expect(saved.zones[0].redTags).toHaveLength(1);
      expect(saved.zones[0].redTags[0]).toMatchObject({
        title: 'Unowned pallet',
        disposition: 'Find the owner',
        status: 'open',
        ownerId: 'u3',
      });
    });

    it('leaves the other zones alone', async () => {
      const { service, repositories } = createService();

      await raise(service, repositories);

      expect(repositories.fiveSLayouts.save.mock.calls[0][0].zones[1].redTags).toHaveLength(0);
    });

    it('keeps the count in step with the list', async () => {
      // A count that disagrees with the list is the kind of wrong number this
      // application has been full of.
      const { service, repositories } = createService();

      await raise(service, repositories);

      expect(repositories.fiveSLayouts.save.mock.calls[0][0].zones[0].redTagCount).toBe(1);
    });

    it('decides the id, the status and the date itself', async () => {
      // Everything the caller can say is the title and what should happen to
      // the item. That is what makes this safe to give to whoever is standing
      // in front of the clutter.
      const { service, repositories } = createService();

      const tag = await raise(service, repositories);

      expect(tag.id).toMatch(/^redtag-/);
      expect(tag.status).toBe('open');
      expect(tag.createdAt).toEqual(expect.any(String));
    });

    it('trims what somebody typed on a phone', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue(planWithZone());

      const tag = await service.addRedTag(
        'l1',
        'z1',
        { title: '  Unowned pallet  ', disposition: '  ' },
        { id: 'u3', organizationId: 'org-1' },
      );

      expect(tag.title).toBe('Unowned pallet');
      expect(tag.disposition).toBe('');
    });

    it('refuses a plan in another organization rather than tagging it', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue(undefined);

      await expect(
        service.addRedTag('l9', 'z1', { title: 'Pallet' }, { id: 'u3', organizationId: 'org-1' }),
      ).rejects.toThrow();
      expect(repositories.fiveSLayouts.save).not.toHaveBeenCalled();
    });

    it('refuses a zone that is not on the plan', async () => {
      // A label outliving its area is the normal end of a 5S zone; tagging
      // into nowhere would look like it worked.
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue(planWithZone());

      await expect(
        service.addRedTag('l1', 'gone', { title: 'Pallet' }, { id: 'u3', organizationId: 'org-1' }),
      ).rejects.toThrow();
      expect(repositories.fiveSLayouts.save).not.toHaveBeenCalled();
    });

    it('scopes the lookup to the caller\u2019s organization', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue(planWithZone());

      await service.addRedTag('l1', 'z1', { title: 'Pallet' }, { id: 'u3', organizationId: 'org-1' });

      expect(repositories.fiveSLayouts.findOne).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'l1', organizationId: 'org-1' } }),
      );
    });
  });

  describe('marking an area cleaned', () => {
    const planWithZone = () => ({
      id: 'l1',
      organizationId: 'org-1',
      zones: [
        { id: 'z1', code: 'A01', lastCleanedAt: '2026-01-01' },
        { id: 'z2', code: 'A02', lastCleanedAt: '2026-01-01' },
      ],
    });

    it('writes today onto the zone that was cleaned', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue(planWithZone());

      const result = await service.markZoneCleaned('l1', 'z1', { id: 'u3', organizationId: 'org-1' });

      const today = todayIn();
      expect(result).toEqual({ zoneId: 'z1', lastCleanedAt: today });
      expect(repositories.fiveSLayouts.save.mock.calls[0][0].zones[0].lastCleanedAt).toBe(today);
    });

    it('takes the date from the server rather than the caller', async () => {
      // A phone's clock is whatever the phone says it is, and this date is
      // what the audit schedule and the monthly report read.
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue(planWithZone());

      const result = await service.markZoneCleaned('l1', 'z1', {
        id: 'u3',
        organizationId: 'org-1',
      } as never);

      expect(result.lastCleanedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('leaves the other areas alone', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue(planWithZone());

      await service.markZoneCleaned('l1', 'z1', { id: 'u3', organizationId: 'org-1' });

      expect(repositories.fiveSLayouts.save.mock.calls[0][0].zones[1].lastCleanedAt).toBe('2026-01-01');
    });

    it('refuses a plan in another organization', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue(undefined);

      await expect(
        service.markZoneCleaned('l9', 'z1', { id: 'u3', organizationId: 'org-1' }),
      ).rejects.toThrow();
      expect(repositories.fiveSLayouts.save).not.toHaveBeenCalled();
    });

    it('refuses a zone that is not on the plan', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue(planWithZone());

      await expect(
        service.markZoneCleaned('l1', 'gone', { id: 'u3', organizationId: 'org-1' }),
      ).rejects.toThrow();
      expect(repositories.fiveSLayouts.save).not.toHaveBeenCalled();
    });
  });

  describe('a plan per floor', () => {
    it('lists them the way somebody walks the place: site, then floor', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.find.mockResolvedValue([
        { id: 'l3', site: 'Plant', floor: '2nd floor', name: 'Offices' },
        { id: 'l1', site: 'Annex', floor: '', name: 'Store' },
        { id: 'l2', site: 'Plant', floor: '1st floor', name: 'Machine shop' },
      ]);

      const layouts = await service.findFiveSLayouts({ id: 'u1', organizationId: 'org-1' });

      expect(layouts.map((layout) => layout.id)).toEqual(['l1', 'l2', 'l3']);
    });

    it('gives an organization with no plan one to draw on', async () => {
      // The same reason a new workspace gets an empty plan rather than
      // nothing: there has to be something to draw on.
      const { service, repositories } = createService();
      repositories.fiveSLayouts.find.mockResolvedValue([]);
      repositories.fiveSLayouts.findOne.mockResolvedValue(undefined);
      repositories.fiveSLayouts.save.mockImplementation(async (value: any) => ({ id: 'made', ...value }));

      const layouts = await service.findFiveSLayouts({ id: 'u1', organizationId: 'org-1' });

      expect(layouts).toHaveLength(1);
      expect(repositories.fiveSLayouts.create).toHaveBeenCalled();
    });

    it('creates a new plan empty, with its site and floor', async () => {
      const { service, repositories } = createService();

      await service.createFiveSLayout(
        { name: 'Machine shop', site: 'Plant', floor: '1st floor' } as never,
        { id: 'u1', organizationId: 'org-1' },
      );

      expect(repositories.fiveSLayouts.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Machine shop',
          site: 'Plant',
          floor: '1st floor',
          organizationId: 'org-1',
          zones: [],
          walls: [],
        }),
      );
    });

    it('will not let a payload put a new plan in another organization', async () => {
      const { service, repositories } = createService();

      await service.createFiveSLayout(
        { name: 'Machine shop', organizationId: 'org-2' } as never,
        { id: 'u1', organizationId: 'org-1' },
      );

      expect(repositories.fiveSLayouts.create).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: 'org-1' }),
      );
    });

    it('reads one plan by name when asked for one', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue({ id: 'l2' });

      await service.findFiveSLayout({ id: 'u1', organizationId: 'org-1' }, 'l2');

      expect(repositories.fiveSLayouts.findOne).toHaveBeenCalledWith({
        where: { organizationId: 'org-1', id: 'l2' },
      });
    });

    it('still means the organization\u2019s plan when no id is given', async () => {
      // What every caller written before there were several means by it.
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue({ id: 'l1' });

      await service.findFiveSLayout({ id: 'u1', organizationId: 'org-1' });

      expect(repositories.fiveSLayouts.findOne).toHaveBeenCalledWith({
        where: { organizationId: 'org-1' },
      });
    });

    it('saves the plan that was named rather than the first one', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue({ id: 'l2', organizationId: 'org-1' });

      await service.upsertFiveSLayout(
        { name: 'Machine shop', site: 'Plant', zones: [], objects: [] } as never,
        { id: 'u1', organizationId: 'org-1' },
        'l2',
      );

      expect(repositories.fiveSLayouts.findOne).toHaveBeenCalledWith({
        where: { organizationId: 'org-1', id: 'l2' },
      });
      expect(repositories.fiveSLayouts.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'l2' }));
    });

    it('writes only the parts of the drawing this save changed', async () => {
      // One person moves a wall while another renames the floor: the second save carried the old wall along.
      const { service, repositories } = createService();
      const walls = [{ id: 'w1', from: 'c1', to: 'c2', thickness: 12 }];
      repositories.fiveSLayouts.findOne.mockResolvedValue({ id: 'l2', name: 'Ground', walls, zones: [] });

      await service.upsertFiveSLayout(
        { name: 'Ground floor', site: 'Plant', scale: '1', zones: [], objects: [], walls: [] } as never,
        { id: 'u1', organizationId: 'org-1' },
        'l2',
        undefined,
        { zones: [], removedZones: [], redTags: [], removedRedTags: [], parts: ['name'] },
      );

      expect(repositories.fiveSLayouts.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Ground floor', walls }));
    });

    it('keeps the floor a plan is of when a save does not mention it', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.findOne.mockResolvedValue({ id: 'l2', floor: '2nd floor' });

      await service.upsertFiveSLayout(
        { name: 'Offices', site: 'Plant', zones: [], objects: [] } as never,
        { id: 'u1', organizationId: 'org-1' },
        'l2',
      );

      expect(repositories.fiveSLayouts.save).toHaveBeenCalledWith(
        expect.objectContaining({ floor: '2nd floor' }),
      );
    });

    it('deletes a plan by id, scoped to the organization in the delete itself', async () => {
      // Not a read and then a check: that is a window in which the identifier
      // can belong to somebody else.
      const { service, repositories } = createService();

      expect(await service.deleteFiveSLayout('l2', { id: 'u1', organizationId: 'org-1' })).toEqual({
        id: 'l2',
        deleted: true,
      });
      expect(repositories.fiveSLayouts.delete).toHaveBeenCalledWith({ id: 'l2', organizationId: 'org-1' });
    });

    it('says nothing was deleted when the plan belongs to another organization', async () => {
      const { service, repositories } = createService();
      repositories.fiveSLayouts.delete.mockResolvedValue({ affected: 0 });

      expect(await service.deleteFiveSLayout('l9', { id: 'u1', organizationId: 'org-1' })).toEqual({
        id: 'l9',
        deleted: false,
      });
    });
  });

  it('creates a default 5S layout when the organization has none', async () => {
    const { service, repositories } = createService();
    repositories.fiveSLayouts.findOne.mockResolvedValue(undefined);

    const layout = await service.findFiveSLayout({ id: 'user-1', organizationId: 'org-1' });

    expect(repositories.fiveSLayouts.findOne).toHaveBeenCalledWith({
      where: { organizationId: 'org-1' },
    });
    expect(repositories.fiveSLayouts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        name: '5S area map',
        backgroundImage: '',
        backgroundOpacity: 0.55,
        showGrid: true,
        zones: [],
        objects: [],
      }),
    );
    expect(layout).toEqual(
      expect.objectContaining({
        organizationId: 'org-1',
        zones: [],
      }),
    );
  });

  it('stores the wall graph the plan is drawn from', async () => {
    // Walls, corners, openings and the scale were never written, so a plan
    // drawn against a real backend was whole on screen and gone after a reload.
    const { service, repositories } = createService();
    repositories.fiveSLayouts.findOne.mockResolvedValue({ id: 'layout-1', organizationId: 'org-1' });

    await service.upsertFiveSLayout(
      {
        name: 'Office 5S map',
        site: 'HQ',
        scale: '1 square = 1 meter',
        zones: [],
        objects: [],
        corners: [{ id: 'c0', x: 0, y: 0 }],
        walls: [{ id: 'w0', from: 'c0', to: 'c1', thickness: 12 }],
        openings: [{ id: 'o0', wallId: 'w0', kind: 'door', offset: 120, width: 21.6 }],
        metresPerUnit: 0.05,
      } as any,
      { id: 'user-1', organizationId: 'org-1' },
    );

    expect(repositories.fiveSLayouts.save).toHaveBeenCalledWith(
      expect.objectContaining({
        corners: [{ id: 'c0', x: 0, y: 0 }],
        walls: [{ id: 'w0', from: 'c0', to: 'c1', thickness: 12 }],
        openings: [{ id: 'o0', wallId: 'w0', kind: 'door', offset: 120, width: 21.6 }],
        metresPerUnit: 0.05,
      }),
    );
  });

  it('keeps the scale a plan was calibrated at when a save does not mention it', async () => {
    // An older client saves without the scale; forgetting it would resize the
    // whole building rather than leave the drawing alone.
    const { service, repositories } = createService();
    repositories.fiveSLayouts.findOne.mockResolvedValue({
      id: 'layout-1',
      organizationId: 'org-1',
      metresPerUnit: 0.05,
    });

    await service.upsertFiveSLayout(
      { name: 'Office 5S map', site: 'HQ', scale: '1 square = 1 meter', zones: [], objects: [] } as any,
      { id: 'user-1', organizationId: 'org-1' },
    );

    expect(repositories.fiveSLayouts.save).toHaveBeenCalledWith(
      expect.objectContaining({ metresPerUnit: 0.05 }),
    );
  });

  it('updates the existing organization 5S layout without accepting payload organization changes', async () => {
    const { service, repositories } = createService();
    const existingLayout = {
      id: 'layout-1',
      organizationId: 'org-1',
      name: 'Old layout',
      zones: [],
      objects: [],
    };
    repositories.fiveSLayouts.findOne.mockResolvedValue(existingLayout);

    await service.upsertFiveSLayout(
      {
        organizationId: 'org-2',
        name: 'Office 5S map',
        site: 'HQ',
        scale: '1 square = 1 meter',
        backgroundImage: 'data:image/png;base64,abc',
        backgroundOpacity: 0.4,
        showGrid: false,
        zones: [{ id: 'zone-1', code: 'A01' }],
        objects: [{ id: 'wall-1', type: 'wall' }],
      } as any,
      { id: 'user-1', organizationId: 'org-1' },
    );

    expect(repositories.fiveSLayouts.findOne).toHaveBeenCalledWith({
      where: { organizationId: 'org-1' },
    });
    expect(repositories.fiveSLayouts.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'layout-1',
        organizationId: 'org-1',
        name: 'Office 5S map',
        site: 'HQ',
        backgroundImage: 'data:image/png;base64,abc',
        backgroundOpacity: 0.4,
        showGrid: false,
        zones: [{ id: 'zone-1', code: 'A01' }],
      }),
    );
  });

  it('filters monthly report activity by requested month', async () => {
    const { service, repositories } = createService();
    repositories.projects.find.mockResolvedValue([{ id: 'project-1', organizationId: 'org-1', progress: 50 }]);
    repositories.tasks.find.mockResolvedValue([
      { id: 'task-june', organizationId: 'org-1', status: 'done', dueDate: '2026-06-10' },
      { id: 'task-july', organizationId: 'org-1', status: 'done', dueDate: '2026-07-10' },
    ]);
    repositories.workLogs.find.mockResolvedValue([
      { id: 'log-june', organizationId: 'org-1', logDate: '2026-06-12', hours: 2 },
      { id: 'log-july', organizationId: 'org-1', logDate: '2026-07-12', hours: 3 },
    ]);
    repositories.timeEntries.find.mockResolvedValue([
      { id: 'time-june', organizationId: 'org-1', workDate: '2026-06-12', hours: 4 },
      { id: 'time-july', organizationId: 'org-1', workDate: '2026-07-12', hours: 6 },
    ]);
    repositories.auditRuns.find.mockResolvedValue([
      { id: 'audit-june', organizationId: 'org-1', createdAt: new Date('2026-06-12T00:00:00.000Z'), score: 80 },
      { id: 'audit-july', organizationId: 'org-1', createdAt: new Date('2026-07-12T00:00:00.000Z'), score: 90 },
    ]);
    repositories.assessmentResponses.find.mockResolvedValue([
      { id: 'response-june', organizationId: 'org-1', submittedAt: new Date('2026-06-12T00:00:00.000Z'), score: 70 },
      { id: 'response-july', organizationId: 'org-1', submittedAt: new Date('2026-07-12T00:00:00.000Z'), score: 90 },
    ]);
    repositories.expenses.find.mockResolvedValue([
      { id: 'expense-june', organizationId: 'org-1', expenseDate: '2026-06-12', status: 'approved', amount: 100 },
      { id: 'expense-july', organizationId: 'org-1', expenseDate: '2026-07-12', status: 'approved', amount: 300 },
    ]);
    repositories.dailyGoals.find.mockResolvedValue([
      { id: 'goal-june-done', organizationId: 'org-1', userId: 'user-1', date: '2026-06-12', completed: true },
      { id: 'goal-june-open', organizationId: 'org-1', userId: 'user-1', date: '2026-06-13', completed: false },
      { id: 'goal-july', organizationId: 'org-1', userId: 'user-1', date: '2026-07-12', completed: true },
    ]);

    const report = await service.monthlyReport({ id: 'user-1', organizationId: 'org-1' }, '2026-06');

    expect(report.period).toBe('2026-06');
    expect(report.totals.tasks).toBe(1);
    expect(report.totals.workLogs).toBe(1);
    // Six, not four: a work log and a clock entry are two places a person
    // records hours, and counting only one of them reported half the month —
    // which is what the per-person table in this same report has always said.
    // A pair that is linked is still counted once; the test below holds that.
    expect(report.totals.totalHours).toBe(6);
    expect(report.totals.auditRuns).toBe(1);
    expect(report.totals.assessmentResponses).toBe(1);
    expect(report.totals.approvedExpenseTotal).toBe(100);
    expect(report.totals.dailyGoals).toBe(2);
    expect(report.totals.completedDailyGoals).toBe(1);
    expect(report.kpis.dailyGoalCompletionRate).toBe(50);
    expect(repositories.dailyGoals.find).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-1',
      },
    });
  });

  // GET /operations/summary: the figures across the top of the web dashboard.
  describe('the dashboard summary', () => {
    const fill = (repositories: ReturnType<typeof createService>['repositories']) => {
      repositories.projects.find.mockResolvedValue([
        { id: 'p-mine', ownerId: 'u1', progress: 10 },
        { id: 'p-worked', ownerId: 'u2', progress: 0 },
        { id: 'p-other', ownerId: 'u2', progress: 90 },
      ]);
      repositories.tasks.find.mockResolvedValue([
        { id: 't1', projectId: 'p-worked', assigneeId: 'u1', status: 'done' },
        { id: 't2', projectId: 'p-worked', assigneeId: 'u1', status: 'todo' },
        { id: 't3', projectId: 'p-other', assigneeId: 'u2', status: 'done' },
      ]);
      // u1's second log is the clock entry's, so its hours are counted once.
      repositories.workLogs.find.mockResolvedValue([
        { id: 'w1', userId: 'u1', hours: 2 },
        { id: 'w2', userId: 'u1', hours: 3 },
        { id: 'w3', userId: 'u2', hours: 8 },
      ]);
      repositories.timeEntries.find.mockResolvedValue([{ userId: 'u1', hours: 3, workLogId: 'w2' }]);
      repositories.auditRuns.find.mockResolvedValue([
        { auditorId: 'u1', score: 80 },
        { auditorId: 'u2', score: 41 },
      ]);
      repositories.assessmentResponses.find.mockResolvedValue([
        { respondentId: 'u1', score: 70 },
        { respondentId: 'u2', score: 90 },
      ]);
      repositories.expenses.find.mockResolvedValue([
        { submittedBy: 'u1', status: 'approved', amount: '1000' },
        { submittedBy: 'u1', status: 'submitted', amount: '5000' },
        { submittedBy: 'u2', status: 'approved', amount: 250 },
      ]);
    };

    it('shows an employee only their own work, and the projects they own or work on', async () => {
      const { service, repositories } = createService();
      fill(repositories);

      const summary = await service.dashboardSummary({ id: 'u1', organizationId: 'org-1', role: 'user' } as any);

      expect(summary.totals).toEqual({
        projects: 2,
        tasks: 2,
        completedTasks: 1,
        workLogs: 2,
        totalHours: 5,
        auditRuns: 1,
        assessmentResponses: 1,
        approvedExpenseTotal: 1000,
      });
      // p-mine has no tasks, so its typed 10% stands; p-worked is half done: (10 + 50) / 2.
      expect(summary.kpis).toEqual({
        taskCompletionRate: 50,
        averageProjectProgress: 30,
        averageAuditScore: 80,
        averageAssessmentScore: 70,
      });
      expect(summary.recent.projects.map((project: { id: string }) => project.id)).toEqual(['p-mine', 'p-worked']);
      // Only their own rows are read, not the organization's whole history.
      expect(repositories.tasks.find).toHaveBeenCalledWith({ where: expect.objectContaining({ assigneeId: 'u1' }) });
      expect(repositories.workLogs.find).toHaveBeenCalledWith({ where: expect.objectContaining({ userId: 'u1' }) });
      expect(repositories.expenses.find).toHaveBeenCalledWith({ where: expect.objectContaining({ submittedBy: 'u1' }) });
    });

    it('shows a manager the whole organization, and reads it in that organization only', async () => {
      const { service, repositories } = createService();
      fill(repositories);

      const summary = await service.dashboardSummary({ id: 'u9', organizationId: 'org-1', role: 'manager' } as any);

      expect(summary.totals).toMatchObject({ projects: 3, tasks: 3, completedTasks: 2, totalHours: 13, approvedExpenseTotal: 1250 });
      // (10 + 50 + 100) / 3, (80 + 41) / 2 and (70 + 90) / 2, rounded.
      expect(summary.kpis).toEqual({
        taskCompletionRate: 67,
        averageProjectProgress: 53,
        averageAuditScore: 61,
        averageAssessmentScore: 80,
      });
      expect(repositories.expenses.find).toHaveBeenCalledWith({ where: { organizationId: 'org-1' } });
    });

    it('answers nothing recorded with zeros, not a division by zero', async () => {
      const { service, repositories } = createService();
      Object.values(repositories).forEach((repository) => (repository as any).find?.mockResolvedValue([]));

      const summary = await service.dashboardSummary({ id: 'u1', organizationId: 'org-1', role: 'admin' } as any);

      expect(summary.kpis).toEqual({
        taskCompletionRate: 0,
        averageProjectProgress: 0,
        averageAuditScore: 0,
        averageAssessmentScore: 0,
      });
      expect(summary.totals.totalHours).toBe(0);
    });
  });

  describe('assessments', () => {
    it('keeps templates and answers in the caller’s organization, newest first', async () => {
      const { service, repositories } = createService();
      repositories.assessmentTemplates.find.mockResolvedValue([]);
      repositories.assessmentResponses.find.mockResolvedValue([]);
      const user = { id: 'u1', organizationId: 'org-1' };

      await service.findAssessmentTemplates(user);
      await service.findAssessmentResponses(user);

      expect(repositories.assessmentTemplates.find).toHaveBeenCalledWith({
        where: { organizationId: 'org-1' },
        order: { createdAt: 'DESC' },
      });
      expect(repositories.assessmentResponses.find).toHaveBeenCalledWith({
        where: { organizationId: 'org-1' },
        order: { submittedAt: 'DESC', createdAt: 'DESC' },
      });
    });

    it('files a new template and answer under the caller, whatever organization the payload names', async () => {
      const { service, repositories } = createService();
      repositories.assessmentTemplates.findOne.mockResolvedValue({ id: 'a1', questions: [] });
      const user = { id: 'u1', organizationId: 'org-1' };

      const template = await service.createAssessmentTemplate({ title: 'Onboarding', organizationId: 'org-2' } as any, user);
      const response = await service.createAssessmentResponse({ templateId: 'a1', organizationId: 'org-2' } as any, user);

      expect(template).toMatchObject({ organizationId: 'org-1', questions: [] });
      expect(response).toMatchObject({ organizationId: 'org-1', respondentId: 'u1', answers: [] });
      expect(response.submittedAt).toBeInstanceOf(Date);
    });

    it('files answers as the signed-in person’s, whoever the payload names, and never re-labels them', async () => {
      const { service, repositories } = createService();
      const user = { id: 'u1', organizationId: 'org-1' };
      repositories.assessmentTemplates.findOne.mockResolvedValue({ id: 'a1', questions: [] });

      const response = await service.createAssessmentResponse({ templateId: 'a1', respondentId: 'u9' } as any, user);
      expect(response).toMatchObject({ respondentId: 'u1' });

      repositories.assessmentResponses.findOne.mockResolvedValue({ id: 'r1', organizationId: 'org-1', respondentId: 'u1' });
      repositories.assessmentResponses.save.mockImplementation(async (value: any) => value);
      await expect(
        service.updateAssessmentResponse('r1', { respondentId: 'u9', status: 'reviewed' } as any, user),
      ).resolves.toMatchObject({ respondentId: 'u1', status: 'reviewed' });
    });

    it('lets only the person who answered change their answers, and works the score out again', async () => {
      const { service, repositories } = createService();
      repositories.assessmentTemplates.findOne.mockResolvedValue({ id: 'a1', questions: [{ id: 'q1', text: '?', type: 'score', maxScore: 5 }] });
      repositories.assessmentResponses.findOne.mockImplementation(async () => ({
        id: 'r1', organizationId: 'org-1', templateId: 'a1', respondentId: 'u1', score: 40, answers: [{ questionId: 'q1', value: 2 }],
      }));
      const edit = { answers: [{ questionId: 'q1', value: 5 }] } as any;

      await expect(service.updateAssessmentResponse('r1', edit, { id: 'u2', organizationId: 'org-1' })).resolves.toMatchObject({ score: 40 });
      await expect(service.updateAssessmentResponse('r1', edit, { id: 'u1', organizationId: 'org-1' })).resolves.toMatchObject({ score: 100 });
    });

    it('edits a template or answer only inside the caller’s organization, and never moves it out', async () => {
      const { service, repositories } = createService();
      const user = { id: 'u1', organizationId: 'org-1' };
      repositories.assessmentTemplates.findOne.mockResolvedValue({ id: 'a1', organizationId: 'org-1', title: 'Old' });
      repositories.assessmentResponses.findOne.mockResolvedValue(null);

      const template = await service.updateAssessmentTemplate('a1', { title: 'New', organizationId: 'org-2' } as any, user);

      expect(template).toMatchObject({ title: 'New', organizationId: 'org-1' });
      expect(repositories.assessmentTemplates.findOne).toHaveBeenCalledWith({ where: { id: 'a1', organizationId: 'org-1' } });
      await expect(service.updateAssessmentResponse('r1', { score: 100 } as any, user)).rejects.toThrow();
      expect(repositories.assessmentResponses.save).not.toHaveBeenCalled();
    });
  });
});
