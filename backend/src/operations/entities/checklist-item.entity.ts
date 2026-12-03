/**
 * One line of a step's checklist (PLAN_V2 M2 sub-items): "turn off the mains", "photograph the label". Ticking it
 * records who and when, so the line itself is the evidence. Belongs to a task; rules in project-plan.ts
 * (checklistRefusal, cleanLine); routes /tasks/:id/checklist in project-plan.controller.ts.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

@Entity('task_checklist_items')
@Index(['taskId', 'position'])
export class TaskChecklistItem extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ type: 'uuid', name: 'task_id' })
  taskId: string;

  @Column({ length: 300 })
  text: string;

  @Column({ type: 'int', default: 0 })
  position: number;

  /** When it was ticked and by whom; both empty while it is open. */
  @Column({ type: 'timestamptz', name: 'done_at', nullable: true })
  doneAt?: Date | null;

  @Column({ name: 'done_by', nullable: true })
  doneBy?: string | null;

  @Column({ name: 'created_by' })
  createdBy: string;

  @Column({ name: 'updated_by', nullable: true })
  updatedBy?: string | null;
}
