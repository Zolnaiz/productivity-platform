/**
 * Operations feature module: every operations controller, service, entity and scheduler.
 */
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Project } from './entities/project.entity';
import { WorkTask } from './entities/task.entity';
import { WorkLog } from './entities/work-log.entity';
import { TimeEntry } from './entities/time-entry.entity';
import { AuditTemplate } from './entities/audit-template.entity';
import { AuditRun } from './entities/audit-run.entity';
import { AssessmentTemplate } from './entities/assessment-template.entity';
import { AssessmentResponse } from './entities/assessment-response.entity';
import { ExpenseItem } from './entities/expense.entity';
import { DailyGoal } from './entities/daily-goal.entity';
import { Idea } from './entities/idea.entity';
import { WeeklyCheckin } from './entities/weekly-checkin.entity';
import { SusResponse, SusRound } from './entities/sus.entity';
import { MonthlySummary } from './entities/monthly-summary.entity';
import { GembaWalk } from './entities/gemba-walk.entity';
import { GembaController } from './gemba.controller';
import { FeedbackController } from './feedback.controller';
import { FeedbackService } from './feedback.service';
import { FeedbackMessage } from './entities/feedback.entity';
import { PersonalNote } from './entities/personal-note.entity';
import { FocusSession } from './entities/focus-session.entity';
import { PersonalController } from './personal.controller';
import { PersonalService } from './personal.service';
import { OrganizationExportController } from './organization-export.controller';
import { OrganizationExportService } from './organization-export.service';
import { TaskImportController } from './task-import.controller';
import { TaskImportService } from './task-import.service';
import { NotesController } from './notes.controller';
import { NotesService } from './notes.service';
import { AccountController } from './account.controller';
import { GembaService } from './gemba.service';
import { DeliverablesController } from './deliverables.controller';
import { DeliverablesService } from './deliverables.service';
import { WorkloadController } from './workload.controller';
import { WorkloadService } from './workload.service';
import { ProjectPlanController } from './project-plan.controller';
import { ProjectPlanService } from './project-plan.service';
import { BlockersController } from './blockers.controller';
import { BlockersService } from './blockers.service';
import { TaskCommentsController } from './task-comments.controller';
import { TaskCommentsService } from './task-comments.service';
import { ProjectTemplatesController } from './project-templates.controller';
import { ProjectTemplatesService } from './project-templates.service';
import { TrashController } from './trash.controller';
import { TrashService } from './trash.service';
import { CertificateReminderService } from './certificate-reminder.service';
import { MonthReportMailService } from './month-report-mail.service';
import { ProjectTemplate } from './entities/project-template.entity';
import { Directive, OrgBranch, OrgTeam, PersonProfile } from './entities/people.entity';
import { PeopleController } from './people.controller';
import { PeopleService } from './people.service';
import { OrgService } from './org.service';
import { DirectivesService } from './directives.service';
import { ApprovalRequest } from './entities/approval-request.entity';
import { ApprovalsController } from './approvals.controller';
import { ApprovalsService } from './approvals.service';
import { PositionExtra, PositionRequirement, SkillCatalogItem } from './entities/skill.entity';
import { PositionsController } from './positions.controller';
import { PositionsService } from './positions.service';
import { PushDevice } from './entities/push-device.entity';
import { PushService } from './push.service';
import { SkillsController } from './skills.controller';
import { SkillsService } from './skills.service';
import { Feedback360, Kpi, PerformanceReview } from './entities/performance.entity';
import { PerformanceController } from './performance.controller';
import { PerformanceService } from './performance.service';
import { CareerController } from './career.controller';
import { CareerService } from './career.service';
import { CreditEntry, DevelopmentGoal } from './entities/development.entity';
import { LeaveEntry } from './entities/leave.entity';
import { LeaveController } from './leave.controller';
import { LeaveService } from './leave.service';
import { ReportPrepTime } from './entities/report-prep.entity';
import { ReportPrepService } from './report-prep.service';
import { DepartmentOutput, MeIndicator, MePillar, MeValue } from './entities/me.entity';
import { MeController } from './me.controller';
import { MeService } from './me.service';
import { AssignmentHistory } from './entities/assignment-history.entity';
import { AssignmentHistoryService } from './assignment-history.service';
import { DevelopmentController } from './development.controller';
import { DevelopmentService } from './development.service';
import { PayController } from './pay.controller';
import { PayService } from './pay.service';
import { CvFileController } from './cv-file.controller';
import { CvFileService } from './cv-file.service';
import { HrAnalyticsController } from './hr-analytics.controller';
import { HrAnalyticsService } from './hr-analytics.service';
import { MyCalendarController } from './my-calendar.controller';
import { DashboardLayoutController } from './dashboard-layout.controller';
import { DashboardLayoutService } from './dashboard-layout.service';
import { MyCalendarService } from './my-calendar.service';
import { OrgSetupController } from './org-setup.controller';
import { OrgSetupService } from './org-setup.service';
import { ProjectPhase } from './entities/project-phase.entity';
import { TaskChecklistItem } from './entities/checklist-item.entity';
import { Blocker } from './entities/blocker.entity';
import { TaskComment } from './entities/task-comment.entity';
import { MonthlySummaryService } from './monthly-summary.service';
import { CheckinsController } from './checkins.controller';
import { CheckinsService } from './checkins.service';
import { SusController } from './sus.controller';
import { SusService } from './sus.service';
import { IdeasController } from './ideas.controller';
import { IdeasService } from './ideas.service';
import { FiveSLayout } from './entities/five-s-layout.entity';
import { Department } from './entities/department.entity';
import { FiveSGuideline } from './entities/five-s-guideline.entity';
import { FiveSLayoutVersion } from './entities/five-s-layout-version.entity';
import { MonthlyReportClose } from './entities/monthly-report-close.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { ReportsController } from './reports.controller';
import { ReportArchiveService } from './report-archive.service';
import { DailyReminderService } from './daily-reminder.service';
import { User } from '../users/entities/user.entity';
import { Attachment } from './entities/attachment.entity';
import { OperationsController } from './operations.controller';
import { OperationsService } from './operations.service';
import { OperationsAuthGuard } from './guards/operations-auth.guard';
import { AttachmentsController } from './attachments.controller';
import { AttachmentsService } from './attachments.service';
import { ATTACHMENT_STORE, createAttachmentStore } from './attachment-store';
import { AuditSchedulerService } from './audit-scheduler.service';
import { PermissionsGuard } from '../shared/guards/permissions.guard';
import { Notification } from './entities/notification.entity';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
      }),
    }),
    TypeOrmModule.forFeature([
      Project,
      ProjectPhase,
      ProjectTemplate,
      WorkTask,
      TaskChecklistItem,
      TaskComment,
      Blocker,
      PersonProfile,
      OrgBranch,
      OrgTeam,
      Directive,
      ApprovalRequest,
      SkillCatalogItem,
      PositionRequirement,
      PositionExtra,
      PushDevice,
      Kpi,
      PerformanceReview,
      Feedback360,
      DevelopmentGoal,
      LeaveEntry,
      ReportPrepTime,
      MePillar,
      MeIndicator,
      MeValue,
      DepartmentOutput,
      AssignmentHistory,
      CreditEntry,
      WorkLog,
      TimeEntry,
      AuditTemplate,
      AuditRun,
      AssessmentTemplate,
      AssessmentResponse,
      ExpenseItem,
      DailyGoal,
      Idea,
      WeeklyCheckin,
      SusRound,
      SusResponse,
      MonthlySummary,
      GembaWalk,
      FeedbackMessage,
      PersonalNote,
      FocusSession,
      FiveSLayout,
      Department,
      FiveSGuideline,
      FiveSLayoutVersion,
      MonthlyReportClose,
      // Read-only here, for the address a notification is emailed to.
      User,
      // Read-only, for the scheduled close to know whose months to close.
      Organization,
      Attachment,
      Notification,
    ]),
  ],
  controllers: [OperationsController, AttachmentsController, NotificationsController, ReportsController, IdeasController, CheckinsController, SusController, GembaController, AccountController, FeedbackController, NotesController, PersonalController, WorkloadController, DeliverablesController, TaskCommentsController, BlockersController, ProjectPlanController, ProjectTemplatesController, TrashController, PeopleController, ApprovalsController, SkillsController, PerformanceController, CareerController, DevelopmentController, PayController, HrAnalyticsController, MyCalendarController, OrgSetupController, DashboardLayoutController, LeaveController, MeController, CvFileController, PositionsController, TaskImportController, OrganizationExportController],
  providers: [
    OperationsService,
    IdeasService,
    CheckinsService,
    SusService,
    MonthlySummaryService,
    GembaService,
    WorkloadService,
    DeliverablesService,
    ProjectPlanService,
    TaskCommentsService,
    BlockersService,
    ProjectTemplatesService,
    TrashService,
    CertificateReminderService,
    MonthReportMailService,
    PeopleService,
    OrgService,
    DirectivesService,
    ApprovalsService,
    SkillsService,
    PositionsService,
    PushService,
    PerformanceService,
    CareerService,
    DevelopmentService,
    PayService,
    CvFileService,
    HrAnalyticsService,
    MyCalendarService,
    DashboardLayoutService,
    LeaveService,
    ReportPrepService,
    MeService,
    AssignmentHistoryService,
    OrgSetupService,
    FeedbackService,
    NotesService,
    TaskImportService,
    OrganizationExportService,
    PersonalService,
    AttachmentsService,
    /*
      Where attachment bytes live, decided once at startup from the
      environment. A misconfigured object store fails here, where somebody is
      watching the service come up, rather than at the first upload from a
      phone in the middle of an audit.
    */
    {
      provide: ATTACHMENT_STORE,
      useFactory: createAttachmentStore,
      inject: [ConfigService],
    },
    AuditSchedulerService,
    ReportArchiveService,
    DailyReminderService,
    NotificationsService,
    OperationsAuthGuard,
    PermissionsGuard,
  ],
  exports: [OperationsService, AttachmentsService, NotificationsService],
})
export class OperationsModule {}
