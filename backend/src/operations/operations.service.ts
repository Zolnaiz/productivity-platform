/**
 * Facade for projects, tasks, work logs, audits and departments. Organisation checks are in OrganizationScope, 5S
 * records in FiveSRecords, tasks in TaskRecords and audits in AuditRecords; this class keeps the public API
 * controllers and tests use, and the reports that read across all of them.
 */
import { RoomLayout, roomsOf } from './five-s-rooms';
import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { Project } from './entities/project.entity';
import { TaskSource, TaskStatus, WorkTask } from './entities/task.entity';
import { WorkLog } from './entities/work-log.entity';
import { TimeEntry } from './entities/time-entry.entity';
import { AuditTemplate } from './entities/audit-template.entity';
import { AuditRun } from './entities/audit-run.entity';
import { AssessmentTemplate } from './entities/assessment-template.entity';
import { AssessmentResponse, AssessmentResponseStatus } from './entities/assessment-response.entity';
import { ExpenseItem, ExpenseStatus } from './entities/expense.entity';
import { TaskChecklistItem } from './entities/checklist-item.entity';
import { DailyGoal } from './entities/daily-goal.entity';
import { FiveSLayout } from './entities/five-s-layout.entity';
import { Department } from './entities/department.entity';
import { FiveSGuideline } from './entities/five-s-guideline.entity';
import { FiveSLayoutVersion } from './entities/five-s-layout-version.entity';
import { User } from '../users/entities/user.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { dashboardFigures } from './dashboard-summary';
import { WeeklyCheckin } from './entities/weekly-checkin.entity';
import { verifyImprovements } from './improvement-verification';
import { projectProgressPercent } from './monthly-people';
import { buildMonthlyReport, MonthRecords, OrganizationRecords, selectMonthRecords } from './monthly-report';
import { FiveSRecords } from './five-s-records';
import { PlanChanges } from './layout-merge';
import { TaskRecords } from './task-records';
import { AuditRecords } from './audit-records';
import { scoreFromAnswers, unanswered } from './audit-score';
import { assertMember, assertOwnProject, OrganizationScope } from './organization-scope';
import { NotificationsService } from './notifications.service';
import { noteAuditBefore } from '../audit/audit-context';
import { dayIn, organizationTimeZone, todayIn } from './task-completion';
import { WorkloadService } from './workload.service';
import { ApprovalsService } from './approvals.service';

type CurrentUser = {
  id?: string;
  role?: string;
  organizationId?: string;
};

/** An edit without the field naming who made the record, which stays as it was created. */
const withoutAuthor = <T extends object, K extends keyof T>(payload: T, field: K): Omit<T, K> => {
  const { [field]: _author, ...rest } = payload;
  return rest;
};

/** What the answers earn. A questionnaire of written answers alone has nothing to fall short on. */
const assessmentScore = (template: AssessmentTemplate, answers: AssessmentResponse['answers']) =>
  scoreFromAnswers(template.questions, answers) ?? 100;

/** What an expense claims: a change to any of these reopens a decided claim. */
const EXPENSE_CLAIM_FIELDS = ['title', 'amount', 'category', 'expenseDate', 'projectId'] as const;

@Injectable()
export class OperationsService {
  constructor(
    private readonly configService: ConfigService,
    @InjectRepository(Project) private projects: Repository<Project>,
    @InjectRepository(WorkTask) private tasks: Repository<WorkTask>,
    @InjectRepository(WorkLog) private workLogs: Repository<WorkLog>,
    @InjectRepository(TimeEntry) private timeEntries: Repository<TimeEntry>,
    @InjectRepository(AuditTemplate) private auditTemplates: Repository<AuditTemplate>,
    @InjectRepository(AuditRun) private auditRuns: Repository<AuditRun>,
    @InjectRepository(AssessmentTemplate) private assessmentTemplates: Repository<AssessmentTemplate>,
    @InjectRepository(AssessmentResponse) private assessmentResponses: Repository<AssessmentResponse>,
    @InjectRepository(ExpenseItem) private expenses: Repository<ExpenseItem>,
    @InjectRepository(DailyGoal) private dailyGoals: Repository<DailyGoal>,
    @InjectRepository(FiveSLayout) private fiveSLayouts: Repository<FiveSLayout>,
    @InjectRepository(Department) private departments: Repository<Department>,
    @InjectRepository(FiveSGuideline) private guidelines: Repository<FiveSGuideline>,
    @InjectRepository(FiveSLayoutVersion) private layoutVersions: Repository<FiveSLayoutVersion>,
    private readonly notifications: NotificationsService,
    /*
      Read-only, to check that the person work is given to belongs to the
      same organization. Optional so the hand-built service in the specs can
      leave it out; the application always has it.
    */
    @Optional() @InjectRepository(User) private readonly users?: Repository<User>,
    // For K6 on the monthly report; optional for the same reason as `users`.
    @Optional() @InjectRepository(WeeklyCheckin) private readonly weeklyCheckins?: Repository<WeeklyCheckin>,
    // The organisation's rule for giving out work (M12); optional for the same reason as `users`.
    @Optional() private readonly workload?: WorkloadService,
    // Requests for work across departments (M1); optional for the same reason.
    @Optional() private readonly approvals?: ApprovalsService,
    // What a check found is listed on the fix (audit-findings.ts); optional for the same reason.
    @Optional() @InjectRepository(TaskChecklistItem) private readonly checklist?: Repository<TaskChecklistItem>,
  ) {
    this.scope = new OrganizationScope(configService);
    this.fiveS = new FiveSRecords(fiveSLayouts, layoutVersions, guidelines, this.scope);
    this.taskRecords = new TaskRecords({
      tasks, projects, fiveSLayouts, guidelines, notifications, scope: this.scope, fiveS: this.fiveS, users, workload, approvals,
    });
    this.audits = new AuditRecords({
      auditTemplates, auditRuns, fiveSLayouts, layoutVersions, tasks, scope: this.scope, fiveS: this.fiveS,
      raiseTask: (payload, user) => this.taskRecords.createTask(payload, user),
      checklist, users,
    });
  }

  /** Which organization a request acts in (organization-scope.ts). */
  private readonly scope: OrganizationScope;

  /** Floor plans, their versions and the 5S guideline (five-s-records.ts). */
  private readonly fiveS: FiveSRecords;

  /** Raising, editing and removing tasks, and what each change sets off (task-records.ts). */
  private readonly taskRecords: TaskRecords;

  /** Checklists, audit runs, their scores on the plan and the work a failing run raises (audit-records.ts). */
  private readonly audits: AuditRecords;

  /**
   * The organization's departments, in the order a person reads a list.
   *
   * By name rather than by when they were created: a department list is the
   * shape of the organization, and somebody looking for Maintenance should
   * find it where the alphabet says it is.
   */
  async findDepartments(user: CurrentUser) {
    const departments = await this.departments.find({ where: this.scope.organizationWhere(user) });

    return departments.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }

  async createDepartment(payload: Partial<Department>, user: CurrentUser) {
    const organizationId = this.scope.resolveOrganizationId(user, payload.organizationId);
    await assertMember(this.users, payload.managerId, organizationId, 'managerId');

    return this.departments.save(this.departments.create({ ...payload, organizationId }));
  }

  async updateDepartment(id: string, payload: Partial<Department>, user: CurrentUser) {
    const department = await this.scope.findOneScoped(this.departments, id, user, 'Department');
    // Only a new manager is checked: a department whose manager has since left can still be renamed.
    if (payload.managerId && payload.managerId !== department.managerId) {
      await assertMember(this.users, payload.managerId, department.organizationId, 'managerId');
    }
    this.scope.assignWithoutOrganizationChange(department, payload);

    return this.departments.save(department);
  }

  /**
   * Retires a department.
   *
   * Soft, like every other record here, and the people and areas that pointed
   * at it are deliberately left pointing at it: a department that is dissolved
   * does not un-happen, and rewriting a hundred rows to null in the same
   * breath is how an undo becomes impossible. What reads them resolves an
   * unknown department to "unassigned", which is the honest answer.
   */
  async removeDepartment(id: string, user: CurrentUser) {
    const department = await this.scope.findOneScoped(this.departments, id, user, 'Department');
    await this.departments.softRemove(department);

    return { id, deleted: true };
  }

  // 5S floor plans, versions and the guideline: the work is in FiveSRecords
  // (five-s-records.ts); these keep the routes calling the service they always did.

  findFiveSGuideline(user: CurrentUser) {
    return this.fiveS.findFiveSGuideline(user);
  }

  saveFiveSGuidelineRecords(records: Record<string, unknown>, user: CurrentUser, baseUpdatedAt?: string) {
    return this.fiveS.saveFiveSGuidelineRecords(records, user, baseUpdatedAt);
  }

  saveFiveSGuidelineContent(content: Record<string, unknown>, user: CurrentUser) {
    return this.fiveS.saveFiveSGuidelineContent(content, user);
  }

  findFiveSLayouts(user: CurrentUser) {
    return this.fiveS.findFiveSLayouts(user);
  }

  /** The organisation's plans added up per room: tags per 100 m², floor-weighted score, audited share. */
  async findFiveSRooms(user: CurrentUser) {
    return roomsOf((await this.fiveS.findFiveSLayouts(user)) as unknown as RoomLayout[]);
  }

  addRedTag(
    planId: string,
    zoneId: string,
    payload: { title: string; disposition?: string },
    user: CurrentUser,
  ) {
    return this.fiveS.addRedTag(planId, zoneId, payload, user);
  }

  markZoneCleaned(planId: string, zoneId: string, user: CurrentUser) {
    return this.fiveS.markZoneCleaned(planId, zoneId, user);
  }

  createFiveSLayout(payload: Partial<FiveSLayout>, user: CurrentUser) {
    return this.fiveS.createFiveSLayout(payload, user);
  }

  deleteFiveSLayout(id: string, user: CurrentUser) {
    return this.fiveS.deleteFiveSLayout(id, user);
  }

  findFiveSLayout(user: CurrentUser, id?: string) {
    return this.fiveS.findFiveSLayout(user, id);
  }

  upsertFiveSLayout(
    payload: Partial<FiveSLayout>, user: CurrentUser, id?: string, baseUpdatedAt?: string, changes?: PlanChanges,
  ) {
    return this.fiveS.upsertFiveSLayout(payload, user, id, baseUpdatedAt, changes);
  }

  findLayoutVersions(layoutId: string, user: CurrentUser) {
    return this.fiveS.findLayoutVersions(layoutId, user);
  }

  keepLayoutVersionNow(layoutId: string, label: string | undefined, user: CurrentUser) {
    return this.fiveS.keepLayoutVersionNow(layoutId, label, user);
  }

  restoreLayoutVersion(layoutId: string, versionId: string, user: CurrentUser) {
    return this.fiveS.restoreLayoutVersion(layoutId, versionId, user);
  }

  /**
   * The organization's projects, each with the progress its tasks show.
   *
   * `project.progress` is an estimate typed for a project that has no tasks yet. Sent as it stood, every screen that
   * read it (home, analytics, the action centre, search) showed another figure than the projects page.
   */
  findProjects(user: CurrentUser) {
    const where = this.scope.organizationWhere(user);

    return Promise.all([
      this.projects.find({ where, order: { createdAt: 'DESC' } }),
      this.tasks.find({ where, select: ['id', 'projectId', 'status'] }),
    ]).then(([projects, tasks]) =>
      projects.map((project) => ({ ...project, progress: projectProgressPercent(project, tasks) })),
    );
  }

  async createProject(payload: Partial<Project>, user: CurrentUser) {
    const organizationId = this.scope.resolveOrganizationId(user, payload.organizationId);
    await assertMember(this.users, payload.ownerId, organizationId, 'ownerId');
    const project = this.projects.create({
      ...payload,
      organizationId,
      ownerId: payload.ownerId || user?.id,
    });
    return this.projects.save(project);
  }

  async updateProject(id: string, payload: Partial<Project>, user: CurrentUser) {
    const project = await this.scope.findOneScoped(this.projects, id, user, 'Project');
    if (payload.ownerId && payload.ownerId !== project.ownerId) {
      await assertMember(this.users, payload.ownerId, project.organizationId, 'ownerId');
    }
    this.scope.assignWithoutOrganizationChange(project, payload);
    return this.projects.save(project);
  }

  async removeProject(id: string, user: CurrentUser) {
    const project = await this.scope.findOneScoped(this.projects, id, user, 'Project');
    await this.projects.softRemove(project);
    return { id, deleted: true };
  }

  // Tasks: the work is in TaskRecords (task-records.ts); these keep the routes calling the service they always did.

  removeTask(id: string, user: CurrentUser) {
    return this.taskRecords.removeTask(id, user);
  }

  findTasks(user: CurrentUser, projectId?: string) {
    return this.taskRecords.findTasks(user, projectId);
  }

  createTask(payload: Partial<WorkTask>, user: CurrentUser) {
    return this.taskRecords.createTask(payload, user);
  }

  createOwnTask(title: string, user: CurrentUser) {
    return this.taskRecords.createOwnTask(title, user);
  }

  removeOwnTask(id: string, user: CurrentUser) {
    return this.taskRecords.removeOwnTask(id, user);
  }

  updateTask(id: string, payload: Partial<WorkTask>, user: CurrentUser, expected: Record<string, unknown> | null = null) {
    return this.taskRecords.updateTask(id, payload, user, expected);
  }

  findWorkLogs(user: CurrentUser) {
    return this.workLogs.find({
      where: user?.role === 'user' ? this.scope.personalWhere(user) : this.scope.organizationWhere(user),
      order: { logDate: 'DESC', createdAt: 'DESC' },
    });
  }

  /** Resolve links once so a task and its recorded hours always name the same project. */
  private async resolveWorkLinks(
    payload: { projectId?: string; taskId?: string },
    user: CurrentUser,
    organizationId: string | undefined,
  ) {
    const scope = { organizationId: organizationId ?? IsNull() };
    let projectId = payload.projectId;

    if (payload.taskId) {
      const task = await this.tasks.findOne({
        where: {
          id: payload.taskId,
          ...scope,
          ...(user?.role === 'user' ? { assigneeId: user.id } : {}),
        },
      });
      if (!task) throw apiError(ErrorCode.ResourceNotFound, 'Task');

      if (projectId && projectId !== task.projectId) {
        throw apiError(ErrorCode.ValidationFailed, 'projectId');
      }
      projectId = task.projectId;
    }

    if (projectId && !(await this.projects.findOne({ where: { id: projectId, ...scope } }))) {
      throw apiError(ErrorCode.ResourceNotFound, 'Project');
    }

    return { projectId, taskId: payload.taskId };
  }

  async createWorkLog(payload: Partial<WorkLog>, user: CurrentUser) {
    const organizationId = this.scope.resolveOrganizationId(user, payload.organizationId);
    const links = await this.resolveWorkLinks(payload, user, organizationId);
    const log = this.workLogs.create({
      ...payload,
      ...links,
      organizationId,
      userId: user?.id,
      logDate: payload.logDate || todayIn(),
    });
    return this.workLogs.save(log);
  }

  async createDailyWorkLog(payload: Partial<WorkLog>, user: CurrentUser) {
    const [record] = await this.saveDailyLogs([payload], payload.organizationId, user);
    return record;
  }

  /**
   * A whole day written up at once (My Day on the web): one log per finished
   * task, so its hours stay linked to it, and one for everything else. All of
   * them are saved together: a day half recorded would be written up again and
   * its hours counted twice.
   */
  createDayLog(day: { logDate?: string; organizationId?: string; entries: Array<Partial<WorkLog>> }, user: CurrentUser) {
    return this.saveDailyLogs(
      day.entries.map((entry) => ({ ...entry, logDate: day.logDate })),
      day.organizationId,
      user,
    );
  }

  /** Each narrative with the time entry it measures, in one transaction; links are checked before anything is written. */
  private async saveDailyLogs(payloads: Array<Partial<WorkLog>>, askedOrganizationId: string | undefined, user: CurrentUser) {
    const organizationId = this.scope.resolveOrganizationId(user, askedOrganizationId);
    const links: Array<Pick<Partial<WorkLog>, 'projectId' | 'taskId'>> = [];
    for (const payload of payloads) links.push(await this.resolveWorkLinks(payload, user, organizationId));

    return this.workLogs.manager.transaction(async (manager) => {
      const workLogs = manager.getRepository(WorkLog);
      const timeEntries = manager.getRepository(TimeEntry);
      const saved: Array<{ workLog: WorkLog; timeEntry: TimeEntry }> = [];
      for (const [index, payload] of payloads.entries()) {
        const logDate = payload.logDate || todayIn();
        const workLog = await workLogs.save(
          workLogs.create({
            ...payload,
            ...links[index],
            organizationId,
            userId: user?.id,
            logDate,
          }),
        );
        const timeEntry = await timeEntries.save(
          timeEntries.create({
            organizationId,
            userId: user?.id,
            projectId: workLog.projectId,
            taskId: workLog.taskId,
            workDate: logDate,
            hours: workLog.hours,
            note: workLog.summary,
            workLogId: workLog.id,
          }),
        );
        saved.push({ workLog, timeEntry });
      }
      return saved;
    });
  }

  findTimeEntries(user: CurrentUser) {
    return this.timeEntries.find({
      where: user?.role === 'user' ? this.scope.personalWhere(user) : this.scope.organizationWhere(user),
      order: { workDate: 'DESC', createdAt: 'DESC' },
    });
  }

  async createTimeEntry(payload: Partial<TimeEntry>, user: CurrentUser) {
    const organizationId = this.scope.resolveOrganizationId(user, payload.organizationId);
    const links = await this.resolveWorkLinks(payload, user, organizationId);
    const entry = this.timeEntries.create({
      ...payload,
      ...links,
      organizationId,
      userId: user?.id,
      workDate: payload.workDate || todayIn(),
    });
    return this.timeEntries.save(entry);
  }

  findDailyGoals(user: CurrentUser, date?: string) {
    return this.dailyGoals.find({
      where: {
        ...this.scope.personalWhere(user),
        ...(date ? { date } : {}),
      },
      order: { date: 'DESC', createdAt: 'DESC' },
    });
  }

  createDailyGoal(payload: Partial<DailyGoal>, user: CurrentUser) {
    const goal = this.dailyGoals.create({
      ...payload,
      organizationId: this.scope.resolveOrganizationId(user, payload.organizationId),
      userId: user?.id || payload.userId,
      date: payload.date || todayIn(),
      completed: payload.completed ?? false,
    });
    return this.dailyGoals.save(goal);
  }

  async updateDailyGoal(id: string, payload: Partial<DailyGoal>, user: CurrentUser) {
    const goal = await this.scope.findOnePersonalScoped(this.dailyGoals, id, user, 'Daily goal');
    this.scope.assignWithoutPersonalScopeChange(goal, payload);
    return this.dailyGoals.save(goal);
  }

  // 5S audits: the work is in AuditRecords (audit-records.ts); these keep the routes calling the service they always did.

  findAuditTemplates(user: CurrentUser) {
    return this.audits.findAuditTemplates(user);
  }

  createAuditTemplate(payload: Partial<AuditTemplate>, user: CurrentUser) {
    return this.audits.createAuditTemplate(payload, user);
  }

  findAuditRuns(user: CurrentUser, zoneId?: string) {
    return this.audits.findAuditRuns(user, zoneId);
  }

  openFixOf(zoneId: string, user: CurrentUser) {
    return this.audits.openFixOf(zoneId, user);
  }

  findAreaStanding(user: CurrentUser) {
    return this.audits.findAreaStanding(user);
  }

  createAuditRun(payload: Partial<AuditRun>, user: CurrentUser) {
    return this.audits.createAuditRun(payload, user);
  }

  raiseAuditFollowUp(id: string, user: CurrentUser) {
    return this.audits.raiseAuditFollowUp(id, user);
  }

  findAssessmentTemplates(user: CurrentUser) {
    return this.assessmentTemplates.find({
      where: this.scope.organizationWhere(user),
      order: { createdAt: 'DESC' },
    });
  }

  createAssessmentTemplate(payload: Partial<AssessmentTemplate>, user: CurrentUser) {
    const template = this.assessmentTemplates.create({
      ...payload,
      organizationId: this.scope.resolveOrganizationId(user, payload.organizationId),
      questions: payload.questions || [],
    });
    return this.assessmentTemplates.save(template);
  }

  async updateAssessmentTemplate(id: string, payload: Partial<AssessmentTemplate>, user: CurrentUser) {
    const template = await this.scope.findOneScoped(this.assessmentTemplates, id, user, 'Assessment template');
    this.scope.assignWithoutOrganizationChange(template, payload);
    return this.assessmentTemplates.save(template);
  }

  findAssessmentResponses(user: CurrentUser) {
    return this.assessmentResponses.find({
      where: this.scope.organizationWhere(user),
      order: { submittedAt: 'DESC', createdAt: 'DESC' },
    });
  }

  async createAssessmentResponse(payload: Partial<AssessmentResponse>, user: CurrentUser) {
    const organizationId = this.scope.resolveOrganizationId(user, payload.organizationId);
    const template = await this.assessmentTemplates.findOne({
      where: { id: payload.templateId, ...(organizationId ? { organizationId } : {}) },
    });
    if (!template) throw apiError(ErrorCode.ResourceNotFound, 'Assessment template');

    const answers = payload.answers || [];
    // Begun or sent, never reviewed: that is for somebody else to say.
    const status = payload.status === AssessmentResponseStatus.IN_PROGRESS ? payload.status : AssessmentResponseStatus.SUBMITTED;
    if (status === AssessmentResponseStatus.SUBMITTED && unanswered(template.questions, answers).length) {
      throw apiError(ErrorCode.QuestionsUnanswered);
    }

    const response = this.assessmentResponses.create({
      ...payload,
      organizationId,
      // The answers are the signed-in person's: a respondent named in the
      // body would let anybody answer in somebody else's name, and the
      // monthly report counts a person's answers by this id. The name shown
      // beside them was still the one sent.
      respondentId: user?.id ?? payload.respondentId,
      respondent: (await this.nameOf(user?.id)) ?? payload.respondent,
      answers,
      status,
      score: assessmentScore(template, answers),
      submittedAt: payload.submittedAt || new Date(),
    });
    return this.assessmentResponses.save(response);
  }

  /** Reviewing one, mostly. Whose answers they are, what they were and what they are worth is not a reviewer's to change. */
  async updateAssessmentResponse(id: string, payload: Partial<AssessmentResponse>, user: CurrentUser) {
    const response = await this.scope.findOneScoped(this.assessmentResponses, id, user, 'Assessment response');
    const { score: _score, respondent: _respondent, answers, ...edit } = withoutAuthor(payload, 'respondentId');
    this.scope.assignWithoutOrganizationChange(response, edit);
    if (answers && response.respondentId === user?.id) {
      const template = await this.assessmentTemplates.findOne({ where: { id: response.templateId } });
      response.answers = answers;
      if (template) response.score = assessmentScore(template, answers);
    }
    return this.assessmentResponses.save(response);
  }

  private async nameOf(userId?: string) {
    const person = userId ? await this.users?.findOne({ where: { id: userId } }) : null;
    return person ? `${person.firstName} ${person.lastName}`.trim() : undefined;
  }

  findExpenses(user: CurrentUser) {
    return this.expenses.find({
      where: this.scope.organizationWhere(user),
      order: { expenseDate: 'DESC', createdAt: 'DESC' },
    });
  }

  async createExpense(payload: Partial<ExpenseItem>, user: CurrentUser) {
    const organizationId = this.scope.resolveOrganizationId(user, payload.organizationId);
    await assertOwnProject(this.projects, payload.projectId, organizationId);
    const expense = this.expenses.create({
      ...payload,
      /*
        Who submitted it is whoever is signed in. The web sent the words
        "Demo Owner" for everybody, and the monthly report finds a person's
        own expenses by this id - so nobody's were ever theirs.
      */
      submittedBy: user?.id ?? payload.submittedBy,
      organizationId,
      expenseDate: payload.expenseDate || todayIn(),
      /*
        A claim starts as a draft or as submitted, never decided. Anybody may
        create one, and an expense sent in as "approved" went straight into the
        month's approved total without a manager ever seeing it.
      */
      status: payload.status === ExpenseStatus.DRAFT ? ExpenseStatus.DRAFT : ExpenseStatus.SUBMITTED,
    });
    return this.expenses.save(expense);
  }

  async updateExpense(id: string, payload: Partial<ExpenseItem>, user: CurrentUser) {
    const expense = await this.scope.findOneScoped(this.expenses, id, user, 'Expense');
    if (payload.projectId && payload.projectId !== expense.projectId) {
      await assertOwnProject(this.projects, payload.projectId, expense.organizationId);
    }

    // Approving or rejecting is a decision about somebody else's claim, as with
    // documents and requests (SELF_REVIEW): a manager's own expense goes to another.
    const deciding = payload.status === ExpenseStatus.APPROVED || payload.status === ExpenseStatus.REJECTED;
    if (deciding && payload.status !== expense.status && expense.submittedBy && expense.submittedBy === user?.id) {
      throw apiError(ErrorCode.SelfReview);
    }

    // Who submitted a claim is settled when it is made. Were it editable, a
    // manager could name a colleague as the submitter and then approve their
    // own expense in a second request, past the check above.
    // A decision covers the claim as it stood. Changing what is claimed after
    // it was approved would let the amount grow past the manager who agreed to
    // it, so new figures go back for a fresh decision unless this edit is one.
    const wasDecided = expense.status === ExpenseStatus.APPROVED || expense.status === ExpenseStatus.REJECTED;
    const changesClaim = EXPENSE_CLAIM_FIELDS.some(
      (field) => field in payload && payload[field] !== undefined && payload[field] !== expense[field],
    );
    const reopened = wasDecided && changesClaim && !deciding ? { status: ExpenseStatus.SUBMITTED } : {};

    this.scope.assignWithoutOrganizationChange(expense, { ...withoutAuthor(payload, 'submittedBy'), ...reopened });
    return this.expenses.save(expense);
  }

  async dashboardSummary(user: CurrentUser) {
    const organization = this.scope.organizationWhere(user);
    /*
      An operator's dashboard counts only their own work (dashboard-summary.ts),
      so only their own rows are read: it used to load the whole organization's
      history on every visit and throw nearly all of it away. Projects stay
      whole, as one of theirs may be a project they only have a task on.
    */
    const own = (field: string) => (user?.role === 'user' ? { ...organization, [field]: user.id } : organization);
    const [projects, tasks, workLogs, timeEntries, auditRuns, assessmentResponses, expenses] = await Promise.all([
      this.projects.find({ where: organization }),
      this.tasks.find({ where: own('assigneeId') }),
      this.workLogs.find({ where: own('userId') }),
      this.timeEntries.find({ where: own('userId') }),
      this.auditRuns.find({ where: own('auditorId') }),
      this.assessmentResponses.find({ where: own('respondentId') }),
      this.expenses.find({ where: own('submittedBy') }),
    ]);

    return dashboardFigures({ projects, tasks, workLogs, timeEntries, auditRuns, assessmentResponses, expenses }, user);
  }

  async monthlyReport(user: CurrentUser, month?: string) {
    const reportMonth = this.resolveReportMonth(month);
    const records = await this.monthRecords(user, reportMonth);

    // Employees can inspect their own monthly results. Managers and
    // administrators retain the team view for review and planning.
    return buildMonthlyReport(records, reportMonth, { id: user?.id, ownOnly: user?.role === 'user' });
  }

  /**
   * One month of the organization's records, for everybody in it.
   *
   * What a closed month stores, so it is always the whole team's: whose view
   * it is decides only how the records are read back.
   */
  async monthRecords(user: CurrentUser, month: string, timeZone?: string): Promise<MonthRecords> {
    return selectMonthRecords(await this.organizationRecords(user), month, timeZone);
  }

  /** Everything the monthly report counts, for the whole organization, read once. */
  async organizationRecords(user: CurrentUser): Promise<OrganizationRecords> {
    const organization = this.scope.organizationWhere(user);
    const [projects, tasks, workLogs, timeEntries, auditRuns, assessmentResponses, expenses, dailyGoals] = await Promise.all([
      this.projects.find({ where: organization }),
      this.tasks.find({ where: organization }),
      this.workLogs.find({ where: organization }),
      this.timeEntries.find({ where: organization }),
      this.auditRuns.find({ where: organization }),
      this.assessmentResponses.find({ where: organization }),
      this.expenses.find({ where: organization }),
      this.dailyGoals.find({ where: organization }),
    ]);

    // K6 needs who wrote a weekly check-in and who was expected to. A service
    // built without those repositories reports K6 as "no data", never as 0%.
    const [weeklyCheckins, members] = await Promise.all([
      this.weeklyCheckins?.find?.({ where: organization }),
      this.users?.find?.({
        where: organization,
        select: { id: true, role: true, isActive: true, createdAt: true } as never,
      }),
    ]);

    return {
      projects,
      tasks,
      workLogs,
      timeEntries,
      auditRuns,
      assessmentResponses,
      expenses,
      dailyGoals,
      weeklyCheckins,
      members: members?.map((member) => ({ id: member.id, role: member.role, isActive: member.isActive, createdAt: member.createdAt })),
    };
  }

  /**
   * PDCA "Check": each audit-raised fix with what the next audit of its area
   * found. An employee sees the fixes given to them; a manager the team's.
   */
  /**
   * A manager's check that a finished, audit-raised fix was done properly.
   *
   * Not by whoever did it: the point of the check is a second pair of eyes.
   * The next audit of the area still decides whether it worked.
   */
  async signOffFix(id: string, user: CurrentUser, now = new Date()) {
    const task = await this.scope.findOneScoped(this.tasks, id, user, 'Task');
    if (task.sourceType !== TaskSource.AUDIT_RUN || task.status !== TaskStatus.DONE) {
      throw apiError(ErrorCode.FixNotDone);
    }
    if (task.assigneeId && task.assigneeId === user?.id) {
      throw apiError(ErrorCode.AccessDenied);
    }

    noteAuditBefore(task, ['fixSignedOffBy', 'fixSignedOffAt']);
    task.fixSignedOffBy = user?.id ?? null;
    task.fixSignedOffAt = now;
    return this.tasks.save(task);
  }

  async improvementVerification(user: CurrentUser) {
    const organization = this.scope.organizationWhere(user);
    const [tasks, runs] = await Promise.all([
      this.tasks.find({ where: { ...organization, sourceType: TaskSource.AUDIT_RUN } }),
      this.auditRuns.find({ where: organization }),
    ]);
    const mine = user?.role === 'user' ? tasks.filter((task) => task.assigneeId === user.id) : tasks;
    return verifyImprovements(mine, runs);
  }

  resolveReportMonth(month?: string) {
    // This month on the organization's calendar, not the server's UTC one.
    return month && /^\d{4}-\d{2}$/.test(month) ? month : dayIn(organizationTimeZone(), new Date()).slice(0, 7);
  }

}
