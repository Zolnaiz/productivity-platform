/**
 * Personal notes, visible only to their author - and pins (PLAN_V2 M3): a note with a day to be reminded on (once,
 * on the morning of that day) that can become the author's own task with one click.
 */
import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ModuleRef } from '@nestjs/core';
import { Cron } from '@nestjs/schedule';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, Repository } from 'typeorm';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { CreateNoteDto, UpdateNoteDto } from './dto/notes.dto';
import { NotificationsService } from './notifications.service';
import { OperationsService } from './operations.service';
import { PersonalNote } from './entities/personal-note.entity';
import { TaskSource } from './entities/task.entity';
import { organizationTimeZone, todayIn } from './task-completion';

type CurrentUser = { id?: string; organizationId?: string };

/** Notes are personal: every query is scoped to the author, never just the organization. */
@Injectable()
export class NotesService {
  private readonly logger = new Logger(NotesService.name);

  constructor(
    @InjectRepository(PersonalNote) private readonly notes: Repository<PersonalNote>,
    // Optional so the hand-built service in the specs can leave them out; the application always has them.
    @Optional() private readonly notifications?: NotificationsService,
    @Optional() private readonly moduleRef?: ModuleRef,
    @Optional() private readonly config?: ConfigService,
  ) {}

  private owner(user: CurrentUser) {
    if (!user?.organizationId || !user.id) throw apiError(ErrorCode.AuthOrganizationRequired);
    return { organizationId: user.organizationId, userId: user.id };
  }

  findMine(user: CurrentUser) {
    // Pins first, then newest.
    return this.notes.find({ where: this.owner(user), order: { pinned: 'DESC', createdAt: 'DESC' }, take: 1000 });
  }

  create(payload: CreateNoteDto, user: CurrentUser) {
    return this.notes.save(
      this.notes.create({
        ...this.owner(user),
        title: payload.title.trim(),
        content: payload.content?.trim() ?? '',
        tag: payload.tag?.trim() ?? '',
        pinned: payload.pinned === true,
        remindOn: payload.remindOn ?? null,
      }),
    );
  }

  private async mine(id: string, user: CurrentUser) {
    const note = await this.notes.findOne({ where: { id, ...this.owner(user) } });
    if (!note) throw apiError(ErrorCode.ResourceNotFound, 'Note');
    return note;
  }

  /** Pins or unpins; sets or clears the reminder day (a new day is reminded again). */
  async update(id: string, change: UpdateNoteDto, user: CurrentUser) {
    const note = await this.mine(id, user);
    if (change.pinned !== undefined) note.pinned = change.pinned;
    if (change.remindOn !== undefined) {
      note.remindOn = change.remindOn;
      note.remindedAt = null;
    }
    return this.notes.save(note);
  }

  /** Turns a note into the author's own task (due on its reminder day); the note keeps the task's id. */
  async makeTask(id: string, user: CurrentUser) {
    const note = await this.mine(id, user);
    if (note.taskId) throw apiError(ErrorCode.RequestState);
    const operations = this.moduleRef!.get(OperationsService, { strict: false });
    const task = await operations.createTask(
      {
        title: note.title.slice(0, 200),
        description: note.content,
        assigneeId: user.id,
        dueDate: note.remindOn ?? undefined,
        // Their own list, as when typed on My Day: theirs to take back, and worth no points.
        sourceType: TaskSource.SELF,
      },
      user,
    );
    note.taskId = task.id;
    note.pinned = false;
    await this.notes.save(note);
    return { note, taskId: task.id };
  }

  /** Every morning: pins whose day has come are reminded to their author, once. */
  @Cron('0 0 8 * * *', { name: 'pin-reminder', timeZone: organizationTimeZone() })
  async scheduledReminders() {
    if (this.config && !this.config.get<boolean>('ENABLE_DAILY_REMINDERS', true)) return;
    try {
      await this.remindPins(todayIn());
    } catch (error) {
      this.logger.error(`pin reminders failed: ${(error as Error).message}`);
    }
  }

  async remindPins(today: string) {
    const due = await this.notes.find({ where: { remindOn: LessThanOrEqual(today), remindedAt: IsNull(), taskId: IsNull() } });
    for (const note of due) {
      note.remindedAt = new Date();
      await this.notes.save(note);
      try {
        await this.notifications?.notify({
          userId: note.userId,
          organizationId: note.organizationId,
          title: `Reminder: ${note.title}`,
          titleKey: 'raised.pinDue',
          titleParams: { title: note.title },
          body: '',
          link: '/notes',
          sourceType: 'personal_note',
          sourceId: `${note.id}:${note.remindOn}`,
        });
      } catch {
        // The note stays; the reminder is not worth failing the round for.
      }
    }
    return { reminded: due.length };
  }

  /** Deletes the caller's own note. Somebody else's is "not found", not "forbidden". */
  async remove(id: string, user: CurrentUser) {
    const note = await this.notes.findOne({ where: { id, ...this.owner(user) } });
    if (!note) throw apiError(ErrorCode.ResourceNotFound, 'Note');
    await this.notes.softRemove(note);
    return { id, deleted: true };
  }
}
