/**
 * Performance (PLAN_V2 M6): KPIs, the period's review, and 360° feedback. Rules in performance.ts; flow in
 * performance.service.ts; routes in performance.controller.ts.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';
import { numericColumn } from '../../shared/entities/numeric-column';

/** One KPI of one person for one period. Its actual is typed (source manual) or counted from the records. */
@Entity('kpis')
@Index(['organizationId', 'userId', 'period'])
export class Kpi extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  /** Whose KPI it is. */
  @Column({ name: 'user_id' })
  userId: string;

  @Column({ length: 160 })
  title: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ length: 20, default: '' })
  unit: string;

  /** higher, lower, range, milestone or rating (performance.ts). */
  @Column({ type: 'varchar', length: 12 })
  method: string;

  /** manual, k1_on_time, tasks_done, project_progress or audit_score. */
  @Column({ type: 'varchar', length: 20, default: 'manual' })
  source: string;

  /** What the source is read from, e.g. the project of project_progress. */
  @Column({ name: 'source_ref', nullable: true })
  sourceRef?: string | null;

  /** "2026-11", "2026-Q4" or "2026". */
  @Column({ length: 7 })
  period: string;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true, transformer: numericColumn })
  baseline?: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true, transformer: numericColumn })
  target?: number | null;

  @Column({ name: 'range_min', type: 'numeric', precision: 12, scale: 2, nullable: true, transformer: numericColumn })
  rangeMin?: number | null;

  @Column({ name: 'range_max', type: 'numeric', precision: 12, scale: 2, nullable: true, transformer: numericColumn })
  rangeMax?: number | null;

  @Column({ type: 'jsonb', default: [] })
  milestones: Array<{ title: string; done: boolean }>;

  /** The actual typed by hand (source manual); counted KPIs leave it empty and are worked out on every read. */
  @Column({ type: 'numeric', precision: 12, scale: 2, nullable: true, transformer: numericColumn })
  actual?: number | null;

  @Column({ type: 'int', default: 0 })
  weight: number;

  /** A manager confirmed the actual. */
  @Column({ name: 'verified_by', nullable: true })
  verifiedBy?: string | null;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt?: Date | null;

  @Column({ name: 'created_by' })
  createdBy: string;
}

/** One person's review of one period, from their own view to the approved rating. */
@Entity('performance_reviews')
@Index(['organizationId', 'userId', 'period'], { unique: true })
export class PerformanceReview extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ length: 7 })
  period: string;

  /** self, manager, hr or approved (performance.ts). */
  @Column({ type: 'varchar', length: 10, default: 'self' })
  stage: string;

  @Column({ name: 'self_rating', type: 'smallint', nullable: true })
  selfRating?: number | null;

  @Column({ name: 'self_note', type: 'text', default: '' })
  selfNote: string;

  @Column({ name: 'manager_rating', type: 'smallint', nullable: true })
  managerRating?: number | null;

  @Column({ name: 'manager_note', type: 'text', default: '' })
  managerNote: string;

  @Column({ type: 'text', default: '' })
  strengths: string;

  @Column({ type: 'text', default: '' })
  improvements: string;

  @Column({ type: 'text', default: '' })
  goals: string;

  @Column({ name: 'manager_id', nullable: true })
  managerId?: string | null;

  @Column({ name: 'hr_note', type: 'text', default: '' })
  hrNote: string;

  @Column({ name: 'final_rating', type: 'smallint', nullable: true })
  finalRating?: number | null;

  /** The KPI score when it was approved, kept so later edits to KPIs do not rewrite a closed review. */
  @Column({ name: 'kpi_score', type: 'numeric', precision: 6, scale: 1, nullable: true, transformer: numericColumn })
  kpiScore?: number | null;

  @Column({ name: 'approved_by', nullable: true })
  approvedBy?: string | null;

  @Column({ name: 'approved_at', type: 'timestamptz', nullable: true })
  approvedAt?: Date | null;

  /** The person read it; their comment, and whether they object (a complaint goes to HR). */
  @Column({ name: 'acknowledged_at', type: 'timestamptz', nullable: true })
  acknowledgedAt?: Date | null;

  @Column({ name: 'employee_comment', type: 'text', default: '' })
  employeeComment: string;

  @Column({ default: false })
  disputed: boolean;
}

/** One 360° answer about a person for a period: from a colleague, their manager or themselves. */
@Entity('feedback_360')
@Index(['organizationId', 'aboutUserId', 'period'])
@Index(['fromUserId', 'aboutUserId', 'period'], { unique: true })
export class Feedback360 extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'about_user_id' })
  aboutUserId: string;

  @Column({ name: 'from_user_id' })
  fromUserId: string;

  /** peer, manager or self. */
  @Column({ type: 'varchar', length: 8 })
  relation: string;

  @Column({ length: 7 })
  period: string;

  @Column({ type: 'text', default: '' })
  strengths: string;

  @Column({ type: 'text', default: '' })
  improvements: string;
}
