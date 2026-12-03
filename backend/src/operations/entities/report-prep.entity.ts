/**
 * How long one person took to prepare one month's report, and how it was made (K5; rules in report-prep.ts).
 * One row per organisation, month, person and method: recording the same again replaces it.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

@Entity('report_prep_times')
@Index(['organizationId', 'period'])
export class ReportPrepTime extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  /** The month the report is for, YYYY-MM. */
  @Column({ type: 'varchar', length: 7 })
  period: string;

  @Column({ name: 'user_id' })
  userId: string;

  /** manual (before the system, the baseline) | system (report-prep.ts PREP_METHODS). */
  @Column({ type: 'varchar', length: 10 })
  method: string;

  @Column({ type: 'int' })
  minutes: number;

  @Column({ type: 'varchar', length: 200, default: '' })
  note: string;
}
