/**
 * The people side of the organisation (PLAN_V2 M4, M12, M13, M14): a person's work profile, branches (the
 * buildings of the map), standing teams inside departments, and directives from the top. Rules live in
 * people.ts, org-structure.ts and directives.ts; routes in people.controller.ts.
 *
 * Kept apart from `users` on purpose: the account (sign-in, role, email) belongs to the users module, while how
 * much a week someone can give, what they are good at and which team they sit in is work information a manager
 * keeps - and removing it must never touch the account.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';
import type { Certificate, Cv } from '../credentials';

/** One person's work profile; created the first time anybody writes to it, defaults until then. */
@Entity('person_profiles')
@Index(['organizationId', 'userId'], { unique: true })
export class PersonProfile extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'user_id' })
  userId: string;

  /** The number on the badge, as the organisation numbers people; free text ("A-0142"). */
  @Column({ name: 'employee_number', type: 'varchar', length: 40, nullable: true })
  employeeNumber?: string | null;

  /** Hours a week this person can give to assigned work; null = the full-time week (workload.ts). */
  @Column({ name: 'weekly_capacity_hours', type: 'int', nullable: true })
  weeklyCapacityHours?: number | null;

  /** Skills a manager recorded, 1-5 each (people.ts cleanSkills). */
  @Column({ type: 'jsonb', default: [] })
  skills: Array<{ name: string; level: number }>;

  /** The standing team within the person's department (org_teams); none is a real state. */
  @Column({ name: 'team_id', type: 'uuid', nullable: true })
  teamId?: string | null;

  /** Given by the person, shown only when both they and the organisation allow it (people.ts visibleAge). */
  @Column({ name: 'birth_year', type: 'int', nullable: true })
  birthYear?: number | null;

  @Column({ name: 'show_age', default: false })
  showAge: boolean;

  /**
   * Which kinds of notification the person also wants by e-mail (notification-prefs.ts): {tasks: false, …}.
   * Empty means everything; requests and directives always go. Set by the person only.
   */
  @Column({ name: 'notification_email', type: 'jsonb', default: {} })
  notificationEmail: Record<string, boolean>;

  /** The person's own home page: which widgets show and in what order (dashboard-layout.ts). Empty = the default. */
  @Column({ name: 'dashboard_layout', type: 'jsonb', default: [] })
  dashboardLayout: Array<{ id: string; hidden: boolean }>;

  /** The person's level Q1-Q5 (jobs.ts): kept apart from the position's grade and from performance. */
  @Column({ name: 'q_level', type: 'smallint', nullable: true })
  qLevel?: number | null;

  /** The position the person aims for (career.ts); set by them, cleared when the promotion is approved. */
  @Column({ name: 'target_position', type: 'varchar', length: 120, nullable: true })
  targetPosition?: string | null;

  /** When they started, for years of experience; the account's creation when not set. Set by a manager. */
  @Column({ name: 'hired_on', type: 'date', nullable: true })
  hiredOn?: string | null;

  /** Certificates a manager recorded, each with the day it ends if it does (credentials.ts). */
  @Column({ type: 'jsonb', default: [] })
  certificates: Certificate[];

  /** The CV the person wrote about themself; none until they do (credentials.ts cleanCv). */
  @Column({ type: 'jsonb', nullable: true })
  cv?: Cv | null;

  @Column({ name: 'updated_by', nullable: true })
  updatedBy?: string | null;
}

/** A branch: one building on the organisation map. Departments point to it (departments.branch_id). */
@Entity('org_branches')
@Index(['organizationId'])
export class OrgBranch extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ length: 80 })
  name: string;

  @Column({ type: 'int', default: 0 })
  position: number;
}

/** A standing team inside a department. Project teams are not stored: org-structure.ts projectTeams. */
@Entity('org_teams')
@Index(['organizationId', 'departmentId'])
export class OrgTeam extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'department_id', type: 'uuid' })
  departmentId: string;

  @Column({ length: 80 })
  name: string;
}

/** A goal the boss gives a manager, broken into projects by the manager (directives.ts). */
@Entity('directives')
@Index(['organizationId', 'status'])
@Index(['assigneeId'])
export class Directive extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ length: 160 })
  title: string;

  @Column({ type: 'text', default: '' })
  description: string;

  @Column({ type: 'date', name: 'due_date', nullable: true })
  dueDate?: string | null;

  @Column({ name: 'created_by' })
  createdBy: string;

  /** The manager it was given to. */
  @Column({ name: 'assignee_id' })
  assigneeId: string;

  /** sent, accepted or done (directives.ts). */
  @Column({ type: 'varchar', length: 12, default: 'sent' })
  status: string;

  @Column({ type: 'timestamptz', name: 'accepted_at', nullable: true })
  acceptedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'done_at', nullable: true })
  doneAt?: Date | null;

  /** The projects it was broken into; its progress is theirs. */
  @Column({ type: 'jsonb', name: 'project_ids', default: [] })
  projectIds: string[];

  /** The M&E indicators (me_indicators) it is measured by: its result, where the projects are its work. */
  @Column({ type: 'jsonb', name: 'indicator_ids', default: [] })
  indicatorIds: string[];
}
