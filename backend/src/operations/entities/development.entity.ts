/**
 * Development (PLAN_V2 M8): goals of the individual development plan, and the credit ledger. Rules in
 * development.ts; flow in development.service.ts; routes in development.controller.ts.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

/** One IDP goal: a skill from one level to another, by one kind of learning (70-20-10). */
@Entity('development_goals')
@Index(['organizationId', 'userId'])
export class DevelopmentGoal extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ length: 60 })
  skill: string;

  @Column({ name: 'current_level', type: 'smallint', default: 0 })
  currentLevel: number;

  @Column({ name: 'target_level', type: 'smallint' })
  targetLevel: number;

  /** experience (70), social (20) or formal (10). */
  @Column({ type: 'varchar', length: 12 })
  kind: string;

  /** What will be done: "lead the March audit", "shadow Bat for a week", "welding course". */
  @Column({ type: 'text', default: '' })
  action: string;

  @Column({ name: 'due_date', type: 'date', nullable: true })
  dueDate?: string | null;

  /** planned, in_progress or done. */
  @Column({ type: 'varchar', length: 12, default: 'planned' })
  status: string;

  /** What came of it, written when done. */
  @Column({ type: 'text', default: '' })
  outcome: string;

  /** The manager who confirmed the outcome; a formal goal verified earns credits once. */
  @Column({ name: 'verified_by', nullable: true })
  verifiedBy?: string | null;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt?: Date | null;

  @Column({ name: 'created_by' })
  createdBy: string;
}

/**
 * One line of a person's credit ledger: earned (positive) or spent (negative), never edited. `key` names what the line
 * is for ("k1:2026-10", "idea:<id>", "spend:<request>"), unique per person, so nothing is awarded twice.
 */
@Entity('credit_entries')
@Index(['organizationId', 'userId'])
@Index(['organizationId', 'userId', 'key'], { unique: true })
export class CreditEntry extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ type: 'int' })
  amount: number;

  /** years, on_time_month, logs_month, idea, training, grant, spend or reversal (development.ts). */
  @Column({ type: 'varchar', length: 16 })
  reason: string;

  @Column({ length: 80 })
  key: string;

  /** When it was earned or spent. */
  @Column({ type: 'date' })
  on: string;

  @Column({ type: 'text', default: '' })
  note: string;

  /** A reversal names the line it undoes. */
  @Column({ name: 'reverses_id', type: 'uuid', nullable: true })
  reversesId?: string | null;

  /** Who made it; empty for the monthly award. */
  @Column({ name: 'created_by', nullable: true })
  createdBy?: string | null;
}
