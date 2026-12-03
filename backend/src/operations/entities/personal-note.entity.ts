import { Column, Entity, Index } from 'typeorm';
import { BaseEntity } from '../../shared/entities/base.entity';

/**
 * A person's own note. Kept on the server so it follows them to another
 * browser or device; read and changed by its author only.
 */
@Entity('personal_notes')
@Index(['organizationId', 'userId'])
export class PersonalNote extends BaseEntity {
  @Column({ name: 'organization_id' })
  organizationId: string;

  @Column({ name: 'user_id' })
  userId: string;

  @Column({ length: 200 })
  title: string;

  @Column({ type: 'text', default: '' })
  content: string;

  @Column({ length: 60, default: '' })
  tag: string;

  /**
   * A pin (PLAN_V2 M3): something to come back to, with or without a day. On its day the author is reminded once
   * (NotesService.remindPins); "make a task" turns it into the author's own task and keeps the task's id here.
   */
  @Column({ default: false })
  pinned: boolean;

  @Column({ name: 'remind_on', type: 'date', nullable: true })
  remindOn?: string | null;

  @Column({ name: 'reminded_at', type: 'timestamptz', nullable: true })
  remindedAt?: Date | null;

  @Column({ name: 'task_id', type: 'uuid', nullable: true })
  taskId?: string | null;
}
