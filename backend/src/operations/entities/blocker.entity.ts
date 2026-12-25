/**
 * Something that stands in the way of the work, said at the morning meeting (blockers.service.ts): what kind it is and
 * where. Open until somebody clears it; cleared ones are kept with who cleared them and when.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

export const BLOCKER_KINDS = ['material', 'equipment', 'information', 'people'] as const;
export type BlockerKind = (typeof BLOCKER_KINDS)[number];

@Entity('blockers')
@Index(['organizationId', 'clearedAt'])
export class Blocker extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ type: 'varchar' })
  kind: BlockerKind;

  /** The place or the thing, in the words of whoever said it: «Савлалт», «Сэрээт ачигч». */
  @Column({ type: 'varchar', length: 120 })
  place: string;

  /** Whose meeting it was said at; null for everybody's. */
  @Column({ type: 'varchar', name: 'department_id', nullable: true })
  departmentId: string | null;

  @Column({ name: 'reported_by' })
  reportedBy: string;

  @Column({ type: 'timestamptz', name: 'cleared_at', nullable: true })
  clearedAt: Date | null;

  @Column({ type: 'varchar', name: 'cleared_by', nullable: true })
  clearedBy: string | null;
}
