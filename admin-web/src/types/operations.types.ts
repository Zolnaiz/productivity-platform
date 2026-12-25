/**
 * Operations shapes: projects, tasks, work logs, audits, report figures.
 */
import type { DailyGoal } from './productivity.types';

export interface Project {
  id: string;
  organizationId?: string;
  name: string;
  description?: string;
  ownerId?: string;
  status: 'planned' | 'active' | 'on_hold' | 'completed' | 'cancelled';
  priority: string;
  progress: number;
  startDate?: string;
  dueDate?: string;
  budget?: number;
  /** Steps finish only by approving their documents (backend project-plan.ts completionRefusal). */
  requiresApproval?: boolean;
}

/**
 * What produced a task that nobody was given by hand. `self` is a line somebody put on their own list: it has no
 * due date and moves neither the on-time measure nor points (backend operations/entities/task.entity.ts).
 */
export type TaskSource = 'five_s_red_tag' | 'audit_run' | 'five_s_improvement' | 'idea' | 'gemba_walk' | 'self';

/**
 * What the server raised, as a key and its parts.
 *
 * The assembled sentence stays in `title` for an export or an email, which
 * have no reader to ask. A screen words the key instead — see
 * `components/common/raisedText.ts`.
 */
export interface RaisedTitle {
  titleKey?: string;
  titleParams?: Record<string, string | number>;
}

export interface WorkTask extends RaisedTitle {
  id: string;
  organizationId?: string;
  title: string;
  description?: string;
  /** The description as a key and its parts, for work the server raised. */
  descriptionKey?: string;
  descriptionParams?: Record<string, string | number>;
  projectId?: string;
  assigneeId?: string;
  reporterId?: string;
  /**
   * Where this task came from. The server raises at most one open task per
   * source, so sending these makes "create tasks" safe to press twice.
   */
  sourceType?: TaskSource;
  sourceId?: string;
  status: 'backlog' | 'todo' | 'in_progress' | 'review' | 'done';
  priority: string;
  dueDate?: string;
  estimatedHours?: number;
  actualHours?: number;
  /** When it was moved to done; set by the server, cleared on reopening. */
  completedAt?: string | null;
  /** Why the area fell short, for a fix an audit raised. */
  rootCause?: string | null;
  /** Review of the task's work documents (deliverables.service): null when none was asked for. */
  reviewStatus?: 'submitted' | 'approved' | 'returned' | null;
  reviewNote?: string | null;
  submittedAt?: string | null;
  /** Its place in the project's plan (projectPlan.service): phase, order in it, the step it waits for. */
  phaseId?: string | null;
  position?: number;
  dependsOnTaskId?: string | null;
  /** Who changed it last; set by the server. */
  updatedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface WorkLog {
  id: string;
  organizationId?: string;
  userId?: string;
  projectId?: string;
  taskId?: string;
  logDate: string;
  summary: string;
  blockers?: string;
  nextSteps?: string;
  hours: number;
}

/** One line of a day written up at once: a task's hours, or (without a task) everything else that was done. */
export interface DayLogEntry {
  taskId?: string;
  summary: string;
  hours: number;
}

export interface TimeEntry {
  id: string;
  organizationId?: string;
  userId?: string;
  projectId?: string;
  taskId?: string;
  workLogId?: string;
  workDate: string;
  startedAt?: string;
  endedAt?: string;
  hours: number;
  note?: string;
}

export interface AuditTemplate {
  id: string;
  organizationId?: string;
  title: string;
  description?: string;
  category: '5s' | 'safety' | 'quality' | 'compliance' | 'risk' | 'operational_excellence';
  industry?: string;
  questions: Array<{
    id: string;
    text: string;
    type: 'score' | 'yes_no' | 'text';
    maxScore?: number;
  }>;
  isActive: boolean;
}

export interface AuditRun {
  id: string;
  organizationId?: string;
  templateId: string;
  auditorId?: string;
  projectId?: string;
  /** The 5S zone audited. The server writes this run's score onto that zone. */
  zoneId?: string;
  /** Which layer of a layered audit this was. The server resets that clock. */
  tier?: number;
  /**
   * The floor plan as it stood when this was walked.
   *
   * A score is only as readable as the drawing behind it: a March result read
   * against a June plan cannot say whether an area improved or was redrawn.
   */
  layoutVersionId?: string;
  layoutVersionOn?: string;
  /** Human-readable place, kept so a run still reads well if the zone is gone. */
  location?: string;
  answers: Array<{
    questionId: string;
    value: string | number | boolean;
    note?: string;
    /** Said on the phone: the question does not apply to this area. */
    notApplicable?: boolean;
  }>;
  score: number;
  status: string;
  createdAt?: string;
}

export interface OperationsSummary {
  totals: {
    projects: number;
    tasks: number;
    completedTasks: number;
    workLogs: number;
    totalHours: number;
    auditRuns: number;
  };
  kpis: {
    taskCompletionRate: number;
    averageProjectProgress: number;
    averageAuditScore: number;
  };
  recent: {
    projects: Project[];
    tasks: WorkTask[];
    workLogs: WorkLog[];
    auditRuns?: AuditRun[];
  };
}

/** What one person did in the month, from everything they left behind. */
export interface MonthlyPerson {
  userId: string;
  completedTasks: number;
  assignedTasks: number;
  hours: number;
  workLogs: number;
  dailyGoals?: number;
  completedDailyGoals?: number;
  auditRuns: number;
  assessments: number;
}

/**
 * A half-year or a year, added up from its months. Closed months contribute
 * exactly what their closed report says.
 */
export interface PeriodReport {
  from: string;
  to: string;
  months: Array<{
    period: string;
    closed: { at: string; by: string | null } | null;
    totals: OperationsMonthlyReport['totals'];
    kpis: OperationsMonthlyReport['kpis'];
  }>;
  /** How many of the months are closed, and so will not change. */
  closedMonths: number;
  people: MonthlyPerson[];
  totals: Omit<OperationsMonthlyReport['totals'], 'projects'>;
  kpis: OperationsMonthlyReport['kpis'];
}

/** A month whose report has been frozen. */
export interface ClosedMonth {
  period: string;
  closedAt: string;
  /** Nobody, when the scheduled close did it. */
  closedBy: string | null;
}

/** What one version of a month is compared on. Null where nothing was counted. */
export interface MonthFigures {
  onTimeDelivery: number | null;
  lateWork: number | null;
  zoneAuditScore: number | null;
  fixClosureDays: number | null;
  checkinRate: number | null;
  completedTasks: number;
  totalHours: number;
}

/** A closed copy of a month that was later reopened. */
export interface MonthVersion {
  closedAt: string;
  /** Nobody, when the scheduled close did it. */
  closedBy: string | null;
  reopenedAt: string;
  reopenedBy: string | null;
  reopenReason: string | null;
  figures: MonthFigures;
}

/** Every version of a month anybody was shown, oldest first, and the month now. */
export interface MonthHistory {
  period: string;
  versions: MonthVersion[];
  current: { closed: { at: string; by: string | null } | null; figures: MonthFigures } | null;
}

export interface ReportMeasurement {
  /** Null means there were no eligible records, not zero performance. */
  value: number | null;
  numerator: number;
  denominator: number;
  excluded: number;
}

/** A record behind a K2 or K4 number: which task, and how many days it contributed. */
export interface MeasurementEvidence {
  id: string;
  title?: string;
  days?: number;
  dueDate?: string;
}

export interface MonthlyMeasurements {
  /** 1: K1, K3 and linkage only. 2 adds K2, K4, K6 and the records behind them. */
  version: 1 | 2;
  timeZone: string;
  referenceDay?: string;
  onTimeDelivery: ReportMeasurement;
  lateWork?: ReportMeasurement;
  zoneAuditScore: ReportMeasurement;
  fixClosureDays?: ReportMeasurement;
  checkinRate?: ReportMeasurement;
  workLinkage: ReportMeasurement;
  evidence?: {
    lateWork: MeasurementEvidence[];
    fixClosureDays: MeasurementEvidence[];
    checkinMissing: Array<{ userId: string; week: string }>;
  };
}

/** One person's part of K1 and K2 (backend deliveryByPerson); a null `userId` is the work nobody was given. */
export interface PersonDelivery {
  userId: string | null;
  onTime: number;
  dated: number;
  late: number;
}

/**
 * One row of the pilot's weekly table: a Monday-to-Sunday week and K1–K6
 * counted over it by the monthly report's own rules
 * (GET /operations/weekly-measurements, backend weekly-measurements.ts).
 */
export interface WeekMeasurements {
  from: string;
  to: string;
  /** False for the week still running, which is counted as of today. */
  complete: boolean;
  measurements: Omit<MonthlyMeasurements, 'version' | 'evidence'>;
}

export interface WeeklyMeasurements {
  from: string;
  to: string;
  timeZone: string;
  /** Only the weeks that have begun; none after today. */
  weeks: WeekMeasurements[];
}

export interface OperationsMonthlyReport {
  period: string;
  /** Absent on older servers and demo snapshots that never measured these. */
  measurements?: MonthlyMeasurements;
  /**
   * When the month was closed and by whom, or nothing while it is open.
   * A closed month is read from what was stored, so its figures no longer
   * move when the work does.
   */
  closed?: { at: string; by: string | null } | null;
  /**
   * Everybody who appears in the month's records.
   *
   * Built from the records rather than the staff list, so somebody who has
   * left still has the month they worked; the page adds the people who left
   * nothing behind, because it knows who was supposed to be there.
   */
  people?: MonthlyPerson[];
  /** K1 and K2 split by whose work it was, for the table by department. Absent from servers older than it. */
  delivery?: PersonDelivery[];
  totals: {
    projects: number;
    tasks: number;
    completedTasks: number;
    /** What the completion rate is made of. Absent from servers older than it. */
    plannedTasks?: number;
    plannedCompleted?: number;
    workLogs: number;
    totalHours: number;
    auditRuns: number;
    assessmentResponses: number;
    expenses: number;
    dailyGoals: number;
    completedDailyGoals: number;
    approvedExpenseTotal: number;
    pendingExpenseTotal: number;
  };
  kpis: {
    completionRate: number;
    dailyGoalCompletionRate: number;
    averageProjectProgress: number;
    averageAssessmentScore: number;
  };
  completedTasks: WorkTask[];
  workLogs: WorkLog[];
  timeEntries: TimeEntry[];
  projects: Project[];
  dailyGoals: DailyGoal[];
  assessmentResponses: Array<{
    id: string;
    organizationId?: string;
    templateId: string;
    respondentId?: string;
    respondent: string;
    department: string;
    status: 'in_progress' | 'submitted' | 'reviewed' | 'rejected';
    score: number;
    answers: Array<{
      questionId: string;
      value: string | number | boolean;
      note?: string;
    }>;
    submittedAt?: string;
  }>;
  expenses: Array<{
    id: string;
    organizationId?: string;
    title: string;
    projectId?: string;
    category: 'tools' | 'travel' | 'materials' | 'software' | 'other';
    amount: number;
    status: 'draft' | 'submitted' | 'approved' | 'rejected';
    expenseDate: string;
    submittedBy?: string;
    note?: string;
  }>;
}

export type VerificationStatus = 'open' | 'done_undated' | 'awaiting_reaudit' | 'verified' | 'improved' | 'not_improved';

/** GET /operations/improvement-verification: did the work an audit raised bring the area back? */
export interface ImprovementVerification {
  standard: number;
  counts: {
    open: number;
    doneUndated: number;
    awaitingReaudit: number;
    verified: number;
    improved: number;
    notImproved: number;
    /** Absent on servers older than the root cause and sign-off. */
    rootCauseRecorded?: number;
    signedOff?: number;
  };
  verificationRate: ReportMeasurement;
  fixes: Array<{
    taskId: string;
    title?: string;
    titleKey?: string;
    titleParams?: Record<string, string | number>;
    assigneeId?: string;
    zoneId?: string;
    status: VerificationStatus;
    triggerRunId: string;
    triggerScore: number | null;
    triggerAt?: string;
    reauditRunId?: string;
    reauditScore?: number;
    reauditAt?: string;
    delta?: number;
    rootCause?: string;
    signedOffBy?: string;
    signedOffAt?: string;
  }>;
}
