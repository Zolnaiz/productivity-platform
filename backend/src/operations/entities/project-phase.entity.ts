/**
 * One phase of a project's plan (PLAN_V2 M2): "Design", "Build", "Hand over". Its steps are the project's tasks
 * whose phaseId points here, ordered by their position. Rules in project-plan.ts; routes in project-plan.controller.ts.
 *
 * Deleting a phase never deletes work: its steps go back to "no phase" (ProjectPlanService.removePhase).
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

@Entity('project_phases')
@Index(['projectId', 'position'])
export class ProjectPhase extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ type: 'uuid', name: 'project_id' })
  projectId: string;

  @Column({ length: 120 })
  name: string;

  @Column({ type: 'int', default: 0 })
  position: number;

  @Column({ type: 'date', name: 'due_date', nullable: true })
  dueDate?: string | null;

  /** Who added it and who changed it last, shown on the plan (PLAN_V2 M2: who added, who changed last). */
  @Column({ name: 'created_by' })
  createdBy: string;

  @Column({ name: 'updated_by', nullable: true })
  updatedBy?: string | null;
}
