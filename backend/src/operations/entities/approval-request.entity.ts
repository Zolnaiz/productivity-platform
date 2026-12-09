/**
 * One request somebody made and somebody else decides (PLAN_V2 M1 approval matrix): work for another department,
 * a skill on one's profile, work past the organisation's limit. Rules in approvals.ts; flow in approvals.service.ts.
 *
 * Who decided, when, and with what reason all stay on the row, and so does who it was first meant for when it was
 * moved up (escalated) or handed to a substitute: the history of a decision is part of the decision.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

@Entity('approval_requests')
@Index(['organizationId', 'status'])
@Index(['approverId', 'status'])
@Index(['requesterId'])
export class ApprovalRequest extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  /** cross_unit_task, skill or over_limit (approvals.ts RequestType). */
  @Column({ type: 'varchar', length: 24 })
  type: string;

  /** submitted, approved, returned or cancelled. */
  @Column({ type: 'varchar', length: 12, default: 'submitted' })
  status: string;

  @Column({ name: 'requester_id' })
  requesterId: string;

  @Column({ name: 'approver_id' })
  approverId: string;

  /** Whom the matrix chose first, when somebody else decides instead (away, the requester, or moved up). */
  @Column({ name: 'original_approver_id', nullable: true })
  originalApproverId?: string | null;

  /** What is asked: {taskId, assigneeId} for work, {name, level} for a skill. */
  @Column({ type: 'jsonb', default: {} })
  payload: Record<string, unknown>;

  /** What the request is about, as people read it: the task's title, "Welding 4/5". */
  @Column({ length: 300, default: '' })
  subject: string;

  /** Why the requester asks, if they said. */
  @Column({ type: 'text', default: '' })
  reason: string;

  @Column({ name: 'decision_note', type: 'text', nullable: true })
  decisionNote?: string | null;

  @Column({ name: 'decided_by', nullable: true })
  decidedBy?: string | null;

  @Column({ name: 'decided_at', type: 'timestamptz', nullable: true })
  decidedAt?: Date | null;

  @Column({ name: 'submitted_at', type: 'timestamptz' })
  submittedAt: Date;

  @Column({ name: 'reminded_at', type: 'timestamptz', nullable: true })
  remindedAt?: Date | null;

  @Column({ name: 'escalated_at', type: 'timestamptz', nullable: true })
  escalatedAt?: Date | null;

  /** Who decides, step by step, as rules (approvals.ts chainFor): one, or an earlier step and then the last. */
  @Column({ type: 'jsonb', default: [] })
  chain: string[];

  /** Which step of the chain the request waits at, from 0. */
  @Column({ type: 'smallint', default: 0 })
  stage: number;

  /** When the current step began (reminders count from it); null on the first step. */
  @Column({ name: 'stage_started_at', type: 'timestamptz', nullable: true })
  stageStartedAt?: Date | null;

  /** Each step's approval so far: who, when, with what note. */
  @Column({ type: 'jsonb', default: [] })
  trail: Array<{ approverId: string; decidedAt: string; note: string | null }>;

  /** While the request waits at a committee step: its members, fixed when the step began (approvals.ts). */
  @Column({ type: 'jsonb', default: [] })
  committee: string[];

  /** The committee's votes at the current step: who, approve or return, with what note, when. */
  @Column({ type: 'jsonb', default: [] })
  votes: Array<{ userId: string; vote: 'approve' | 'return'; note: string | null; at: string }>;
}
