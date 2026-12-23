/**
 * One remark on a task: a question to whoever gave it out, or what stands in the way. Written and read by whoever
 * can open the task (task-comments.service.ts); never edited, only taken back, so an answer keeps its question.
 */
import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

@Entity('task_comments')
@Index(['taskId', 'createdAt'])
export class TaskComment extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ type: 'uuid', name: 'task_id' })
  taskId: string;

  @Column({ name: 'author_id' })
  authorId: string;

  @Column({ type: 'text' })
  text: string;
}
