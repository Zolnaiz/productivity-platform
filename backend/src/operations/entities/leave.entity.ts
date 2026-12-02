/**
 * A person's leave (PLAN_V2 M12): from which day to which day, and why. It lowers their capacity for the workload
 * week (leave.ts) and marks them away for the approval matrix. The kind and note are for the person, whoever recorded it
 * and administrators; other planners see only that they are away (LeaveService).
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

@Entity('leave_entries')
@Index(['organizationId', 'userId'])
export class LeaveEntry extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ name: 'starts_on', type: 'date' })
  startsOn: string;

  @Column({ name: 'ends_on', type: 'date' })
  endsOn: string;

  /** vacation | sick | training | other (leave.ts LEAVE_KINDS). */
  @Column({ type: 'varchar', length: 12 })
  kind: string;

  @Column({ type: 'varchar', length: 200, default: '' })
  note: string;

  /** Who recorded it: the person, or a manager for them. */
  @Column({ name: 'created_by' })
  createdBy: string;
}
