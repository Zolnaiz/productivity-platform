/**
 * Monitoring and evaluation (M&E): the organisation's pillars and indicators, the values typed for each month, and
 * each department's monthly output for the productivity accounts. Rules in me-framework.ts and
 * productivity-accounts.ts; flow in me.service.ts.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';
import { numericColumn } from '../../shared/entities/numeric-column';

/** A heading indicators are grouped under: "Delivery", "Quality", "People"… */
@Entity('me_pillars')
@Index(['organizationId'])
export class MePillar extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ length: 80 })
  name: string;

  @Column({ length: 400, default: '' })
  description: string;

  @Column({ type: 'smallint', default: 0 })
  position: number;
}

/** One indicator followed month by month from a baseline towards a target. */
@Entity('me_indicators')
@Index(['organizationId'])
export class MeIndicator extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'pillar_id', type: 'uuid', nullable: true })
  pillarId?: string | null;

  @Column({ length: 160 })
  name: string;

  @Column({ length: 20, default: '' })
  unit: string;

  /** higher or lower: which way is better. */
  @Column({ type: 'varchar', length: 6, default: 'higher' })
  direction: string;

  /** manual, or a figure the platform counts (me-framework.ts INDICATOR_SOURCES). */
  @Column({ type: 'varchar', length: 20, default: 'manual' })
  source: string;

  /** A department's indicator (manual and output_per_hour only); null for the organisation's. */
  @Column({ name: 'department_id', type: 'uuid', nullable: true })
  departmentId?: string | null;

  @Column({ name: 'baseline_period', type: 'varchar', length: 7, nullable: true })
  baselinePeriod?: string | null;

  /** As typed; null reads the series' own value in the baseline month. */
  @Column({ name: 'baseline_value', type: 'numeric', precision: 16, scale: 4, nullable: true, transformer: numericColumn })
  baselineValue?: number | null;

  @Column({ name: 'target_period', type: 'varchar', length: 7, nullable: true })
  targetPeriod?: string | null;

  @Column({ name: 'target_value', type: 'numeric', precision: 16, scale: 4, nullable: true, transformer: numericColumn })
  targetValue?: number | null;

  /** Its share in the composite index; 0 leaves it out. */
  @Column({ type: 'smallint', default: 1 })
  weight: number;

  /** trend or growth (indicator-math.ts forecast). */
  @Column({ name: 'forecast_method', type: 'varchar', length: 8, default: 'trend' })
  forecastMethod: string;

  @Column({ name: 'created_by', nullable: true })
  createdBy?: string | null;
}

/** A typed indicator's value for one month. */
@Entity('me_values')
@Index(['indicatorId', 'period'])
export class MeValue extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'indicator_id', type: 'uuid' })
  indicatorId: string;

  /** YYYY-MM. */
  @Column({ length: 7 })
  period: string;

  @Column({ type: 'numeric', precision: 16, scale: 4, transformer: numericColumn })
  value: number;

  @Column({ name: 'entered_by', nullable: true })
  enteredBy?: string | null;
}

/** A department's output, and optionally its payroll, for one month: the numerator of its productivity. */
@Entity('department_outputs')
@Index(['organizationId', 'period'])
export class DepartmentOutput extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'department_id', type: 'uuid' })
  departmentId: string;

  /** YYYY-MM. */
  @Column({ length: 7 })
  period: string;

  /** In ₮. */
  @Column({ type: 'numeric', precision: 16, scale: 2, transformer: numericColumn })
  output: number;

  /** The department's total payroll in ₮; never a person's. */
  @Column({ type: 'numeric', precision: 16, scale: 2, nullable: true, transformer: numericColumn })
  payroll?: number | null;

  @Column({ length: 300, default: '' })
  note: string;

  @Column({ name: 'entered_by', nullable: true })
  enteredBy?: string | null;
}
