/**
 * A saved project plan to start new projects from (PLAN_V2 M2): phases, steps, checklists and which step waits for
 * which, with dates as days after the start (project-templates.ts TemplatePlan). Saved and applied by
 * ProjectTemplatesService; nothing in it points at the project it came from, so deleting either leaves the other.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';
import type { TemplatePlan } from '../project-templates';

@Entity('project_templates')
@Index(['organizationId', 'name'])
export class ProjectTemplate extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ length: 120 })
  name: string;

  @Column({ type: 'jsonb' })
  plan: TemplatePlan;

  /** How many steps the plan holds, for the list without reading every plan. */
  @Column({ name: 'step_count', type: 'int', default: 0 })
  stepCount: number;

  @Column({ name: 'created_by' })
  createdBy: string;
}
