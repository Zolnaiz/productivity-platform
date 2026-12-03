/**
 * One change of where a person works (PLAN_V2 M1, M13): their position, department or team, from what to what, with
 * the names as they read that day, who made it and why. Lines are only ever added; the timeline is read from them
 * (assignment-history.ts). Written by AssignmentHistoryService and, for a title edited on the account, UsersService.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';
import type { AssignmentField } from '../assignment-history';

@Entity('assignment_history')
@Index(['organizationId', 'userId', 'createdAt'])
export class AssignmentHistory extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'user_id' })
  userId: string;

  /** position | department | team (assignment-history.ts ASSIGNMENT_FIELDS). */
  @Column({ type: 'varchar', length: 12 })
  field: AssignmentField;

  /** A title for a position, an id for a department or team; null for none. */
  @Column({ name: 'from_value', type: 'varchar', length: 160, nullable: true })
  fromValue: string | null;

  @Column({ name: 'to_value', type: 'varchar', length: 160, nullable: true })
  toValue: string | null;

  /** The words shown for it that day: a department renamed later does not rewrite the past. */
  @Column({ name: 'from_label', type: 'varchar', length: 160, nullable: true })
  fromLabel: string | null;

  @Column({ name: 'to_label', type: 'varchar', length: 160, nullable: true })
  toLabel: string | null;

  /** map | promotion | account | profile | setup (assignment-history.ts ASSIGNMENT_REASONS). */
  @Column({ type: 'varchar', length: 12 })
  reason: string;

  @Column({ name: 'changed_by' })
  changedBy: string;
}
