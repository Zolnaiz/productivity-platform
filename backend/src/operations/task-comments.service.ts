/**
 * What people write under a task (/tasks/:id/comments). Whoever can open the task reads and writes: a worker only on
 * their own work, everybody who runs work on any task of the organisation - the same line /tasks draws. The person
 * the task is with and the one who gave it out are told, except whoever wrote it.
 */
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { hasPermission } from '../shared/roles';
import { TaskComment } from './entities/task-comment.entity';
import { WorkTask } from './entities/task.entity';
import { NotificationsService } from './notifications.service';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

/** Room for a paragraph; more belongs in the task's documents. */
export const MAX_COMMENT_LENGTH = 2000;

@Injectable()
export class TaskCommentsService {
  private readonly logger = new Logger(TaskCommentsService.name);

  constructor(
    @InjectRepository(TaskComment) private readonly comments: Repository<TaskComment>,
    @InjectRepository(WorkTask) private readonly tasks: Repository<WorkTask>,
    private readonly notifications: NotificationsService,
  ) {}

  /** The task, or "not found" for somebody who could not open it: whether it exists is not theirs to learn. */
  private async taskFor(taskId: string, user: CurrentUser) {
    if (!user?.id || !user.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    const task = await this.tasks.findOne({ where: { id: taskId, organizationId: user.organizationId } });
    if (!task || (user.role === 'user' && task.assigneeId !== user.id)) throw apiError(ErrorCode.ResourceNotFound, 'Task');
    return { task, me: user.id };
  }

  private of(task: WorkTask) {
    return this.comments.find({ where: { taskId: task.id }, order: { createdAt: 'ASC' } });
  }

  async list(taskId: string, user: CurrentUser) {
    return this.of((await this.taskFor(taskId, user)).task);
  }

  async add(taskId: string, text: unknown, user: CurrentUser) {
    const { task, me } = await this.taskFor(taskId, user);
    const words = typeof text === 'string' ? text.trim() : '';
    if (!words || words.length > MAX_COMMENT_LENGTH) throw apiError(ErrorCode.ValidationFailed, 'text');

    const comment = await this.comments.save(
      this.comments.create({ organizationId: task.organizationId, taskId: task.id, authorId: me, text: words }),
    );
    await this.tellOthers(task, comment);
    return this.of(task);
  }

  /** Takes a remark back: one's own, or anybody's for whoever may delete the task itself. */
  async remove(taskId: string, commentId: string, user: CurrentUser) {
    const { task, me } = await this.taskFor(taskId, user);
    const comment = await this.comments.findOne({ where: { id: commentId, taskId: task.id } });
    if (!comment) throw apiError(ErrorCode.ResourceNotFound, 'Comment');
    if (comment.authorId !== me && !hasPermission(user.role, 'tasks:delete')) throw apiError(ErrorCode.AccessDenied);
    await this.comments.softRemove(comment);
    return this.of(task);
  }

  private async tellOthers(task: WorkTask, comment: TaskComment) {
    const people = new Set([task.assigneeId, task.reporterId]);
    people.delete(comment.authorId);
    for (const userId of people) {
      if (!userId) continue;
      try {
        await this.notifications.notify({
          userId,
          organizationId: task.organizationId,
          title: `New comment: ${task.title}`,
          titleKey: 'raised.taskComment',
          titleParams: { title: task.title },
          body: comment.text,
          link: `/tasks/${task.id}`,
          sourceType: 'work_task_comment',
          sourceId: comment.id,
        });
      } catch (error) {
        // The remark is saved and stands under the task; the notice is an extra.
        this.logger.warn(`Notice of comment ${comment.id} was not delivered: ${(error as Error).message}`);
      }
    }
  }
}
