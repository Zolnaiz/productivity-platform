/**
 * The organisation's skills catalogue and what each position needs (PLAN_V2 M4; rules in skills.ts, routes in
 * skills.controller.ts). A person's own skills stay on their profile (person_profiles.skills).
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';
import { numericColumn } from '../../shared/entities/numeric-column';

/** One skill the organisation tracks, in one of four groups: A core, B professional/technical, C leadership, D strategic. */
@Entity('skill_catalog')
@Index(['organizationId'])
export class SkillCatalogItem extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ length: 60 })
  name: string;

  @Column({ name: 'skill_group', type: 'varchar', length: 1 })
  group: string;

  @Column({ type: 'text', default: '' })
  description: string;
}

/** The skills, and the level of each, that a position needs. One row per position title (skills.ts positionKey). */
@Entity('position_requirements')
@Index(['organizationId', 'positionKey'], { unique: true })
export class PositionRequirement extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  /** The title as people carry it (users.position), for showing. */
  @Column({ length: 120 })
  position: string;

  /** The title compared without case or spaces, so "Welder" and " welder" are one position. */
  @Column({ name: 'position_key', length: 120 })
  positionKey: string;

  @Column({ type: 'jsonb', default: [] })
  requirements: Array<{ name: string; level: number }>;

  /** The job family it belongs to ("Welding", "Finance"), for comparing grades within it (M5). */
  @Column({ name: 'job_family', type: 'varchar', length: 80, nullable: true })
  jobFamily?: string | null;

  /** The job description: purpose and duties, as the organisation writes it. */
  @Column({ type: 'text', default: '' })
  description: string;

  /** The six grading factors, 1-5 each (jobs.ts), and the weighted score they give. */
  @Column({ name: 'grade_factors', type: 'jsonb', nullable: true })
  gradeFactors?: Record<string, number> | null;

  @Column({ name: 'grade_score', type: 'numeric', precision: 4, scale: 2, nullable: true, transformer: numericColumn })
  gradeScore?: number | null;

  /** none, proposed (waiting in the approval matrix) or approved. */
  @Column({ name: 'grade_status', type: 'varchar', length: 10, default: 'none' })
  gradeStatus: string;

  @Column({ name: 'graded_by', nullable: true })
  gradedBy?: string | null;

  @Column({ name: 'graded_at', type: 'timestamptz', nullable: true })
  gradedAt?: Date | null;

  /** What else the position asks of somebody promoted into it (career.ts): a Q level, years, a review rating. */
  @Column({ name: 'min_q_level', type: 'smallint', nullable: true })
  minQLevel?: number | null;

  @Column({ name: 'min_years', type: 'smallint', nullable: true })
  minYears?: number | null;

  @Column({ name: 'min_rating', type: 'smallint', nullable: true })
  minRating?: number | null;

  /** Names of the certificates a promotion into it asks for, held and not ended (career.ts). */
  @Column({ name: 'required_certificates', type: 'jsonb', default: [] })
  requiredCertificates: string[];

  /** Names of the trainings a promotion into it asks for, finished and verified (career.ts). */
  @Column({ name: 'required_trainings', type: 'jsonb', default: [] })
  requiredTrainings: string[];

  /** The unit the position belongs to (PLAN_V2 M1; positions.ts). */
  @Column({ name: 'department_id', type: 'varchar', nullable: true })
  departmentId?: string | null;

  /** How many people it is meant for; null when not set (positions.ts seats). */
  @Column({ type: 'smallint', nullable: true })
  headcount?: number | null;

  /** The position it reports to, by its key; never a loop (positions.ts makesLoop). */
  @Column({ name: 'reports_to_key', type: 'varchar', length: 120, nullable: true })
  reportsToKey?: string | null;

  @Column({ name: 'updated_by', nullable: true })
  updatedBy?: string | null;
}

/**
 * A position somebody holds besides their main one (users.position): the 5S coordinator, a safety officer. Ending it
 * sets `endedAt` rather than deleting, so who held what, from when to when, stays (positions.ts extraRefusal).
 */
@Entity('position_extras')
@Index(['organizationId', 'userId'])
@Index(['organizationId', 'positionKey'])
export class PositionExtra extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'position_key', length: 120 })
  positionKey: string;

  /** The title as it read when given, for showing. */
  @Column({ length: 120 })
  position: string;

  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt: Date;

  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true })
  endedAt?: Date | null;

  @Column({ name: 'assigned_by' })
  assignedBy: string;

  @Column({ name: 'ended_by', type: 'varchar', nullable: true })
  endedBy?: string | null;
}
