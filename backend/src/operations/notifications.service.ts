/**
 * In-app notifications (and optional e-mail) for assignments, reviews and reminders. Other services call
 * notify(); wording comes from raised-wording so web and mail say the same thing. The inbox gets everything; e-mail
 * follows each person's choices (notification-prefs.ts). Also: who was told about a task, and when they read it.
 */
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Like, Repository } from 'typeorm';
import { Notification, NotificationKind } from './entities/notification.entity';
import { User } from '../users/entities/user.entity';
import { Organization } from '../organizations/entities/organization.entity';
import { MAILER, Mailer } from '../shared/mail/mailer';
import { mailLanguageOf } from '../shared/mail/wording';
import { wordRaised } from './raised-wording';
import { PersonProfile } from './entities/people.entity';
import { categoryOf, cleanPrefs, describePrefs, emailWanted } from './notification-prefs';
import { PushService } from './push.service';

type CurrentUser = { id?: string; organizationId?: string } | undefined;

export interface NotificationRequest {
  userId: string;
  organizationId?: string;
  kind?: NotificationKind;
  title: string;
  /** The title as a key and its parts, so an inbox reads in its own language. */
  titleKey?: string;
  titleParams?: Record<string, string | number>;
  body?: string;
  /** The body as a key and its parts, so the inbox reads in its own language. */
  bodyKey?: string;
  bodyParams?: Record<string, string | number>;
  link?: string;
  sourceType?: string;
  sourceId?: string;
}

/** Postgres's code for a unique constraint, which is how a race is reported. */
const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: string }).code === '23505';

/**
 * Telling somebody.
 *
 * Everything the application raises — an audit due at six in the morning, a
 * red-tag decision when a hold runs out, a task somebody assigns by hand — was
 * left in a list to be discovered. This is the other half: the work still
 * lives in its own table, and this says it exists, to one person, once.
 *
 * "Once" is the whole difficulty. The scheduler is designed to be safe to run
 * again, so it raises the same due audit every morning until it is done; if
 * each run notified, the inbox would be the last thing anybody read. The
 * source type and id make repetition harmless — the same event reaches the
 * same person exactly once, and the database is the arbiter rather than a
 * lookup that two replicas can both pass.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectRepository(Notification) private readonly notifications: Repository<Notification>,
    /*
      The people, for their addresses. A notification is addressed by user id
      because that is what the rest of the application knows; an email needs
      the one thing the notification does not carry.
    */
    @InjectRepository(User) private readonly users: Repository<User>,
    @Inject(MAILER) private readonly mailer: Mailer,
    private readonly configService: ConfigService,
    // For the language an email is written in.
    @Optional()
    @InjectRepository(Organization)
    private readonly organizations?: Repository<Organization>,
    // Each person's e-mail choices; optional so the hand-built service in the specs can leave it out.
    @Optional()
    @InjectRepository(PersonProfile)
    private readonly profiles?: Repository<PersonProfile>,
    // Pushes to the person's phones (push.service.ts); off without Firebase settings, absent in hand-built specs.
    @Optional() private readonly push?: PushService
  ) {}

  private async emailChoices(userId: string) {
    if (!this.profiles) return {};
    const profile = await this.profiles.findOne({
      where: { userId },
      select: ['notificationEmail'],
    });
    return profile?.notificationEmail ?? {};
  }

  /** My e-mail choices, every category with whether it can be changed. */
  async preferences(user: CurrentUser) {
    if (!user?.id) return [];
    return describePrefs(await this.emailChoices(user.id));
  }

  /** Changes my e-mail choices; must-reach categories are ignored (notification-prefs.ts cleanPrefs). */
  async setPreferences(input: unknown, user: CurrentUser) {
    if (!user?.id || !user.organizationId || !this.profiles) return [];
    const profile =
      (await this.profiles.findOne({
        where: { organizationId: user.organizationId, userId: user.id },
      })) ??
      this.profiles.create({
        organizationId: user.organizationId,
        userId: user.id,
        skills: [],
        showAge: false,
      });
    profile.notificationEmail = { ...(profile.notificationEmail ?? {}), ...cleanPrefs(input) };
    await this.profiles.save(profile);
    return describePrefs(profile.notificationEmail);
  }

  /**
   * Who was told about a task and whether they have read it (PLAN_V2 §2 "хэн хэзээ уншсан"), for whoever gives out
   * work: one row per notification about that task, oldest first.
   */
  async receiptsForTask(taskId: string, user: CurrentUser) {
    if (!user?.organizationId) return [];
    const organizationId = user.organizationId;
    // The assignment notice carries the task's id; "you can start" carries it before a colon (task:prerequisite).
    const [told, ready] = await Promise.all([
      this.notifications.find({
        where: { organizationId, sourceType: 'work_task', sourceId: taskId },
      }),
      this.notifications.find({
        where: { organizationId, sourceType: 'work_task_ready', sourceId: Like(`${taskId}:%`) },
      }),
    ]);
    return [...told, ...ready]
      .sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt))
      .map((row) => ({
        userId: row.userId,
        kind: row.sourceType,
        toldAt: row.createdAt,
        readAt: row.readAt ?? null,
      }));
  }

  /** The organization's language, or none - and then the English sentence. */
  private async languageFor(organizationId?: string) {
    if (!organizationId || !this.organizations) return undefined;

    const organization = await this.organizations.findOne({ where: { id: organizationId } });

    return mailLanguageOf(organization?.settings);
  }

  /**
   * Sends the same words to the person's address.
   *
   * Only for a notification that was just created — the dedupe above returns
   * the existing one without coming here — so an audit the scheduler re-raises
   * every morning is emailed once rather than daily.
   *
   * Everything is swallowed on purpose. The notification is the record; work
   * that was raised and not emailed is still raised, and an inbox that exists
   * inside the product is what somebody comes back to.
   */
  private async alsoByEmail(notification: Notification) {
    try {
      // The person's own choice for this kind; requests and directives always go (notification-prefs.ts).
      if (
        !emailWanted(
          await this.emailChoices(notification.userId),
          categoryOf(notification.sourceType, notification.kind)
        )
      )
        return;

      const recipient = await this.users.findOne({ where: { id: notification.userId } });

      if (!recipient?.email) return;

      const base = (this.configService.get<string>('APP_BASE_URL') ?? '').replace(/\/$/, '');
      // In the language they read in, or else the organization's.
      const language =
        mailLanguageOf({ language: recipient.language }) ??
        (await this.languageFor(notification.organizationId ?? recipient.organizationId));

      await this.mailer.send({
        to: recipient.email,
        subject: wordRaised(
          notification.titleKey,
          notification.titleParams,
          language,
          notification.title
        ),
        body: [
          notification.body || notification.bodyKey
            ? wordRaised(notification.bodyKey, notification.bodyParams, language, notification.body)
            : '',
          base ? `${base}${notification.link}` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      });
    } catch {
      this.logger.warn(`Could not email the notification for ${notification.userId}`);
    }
  }

  /**
   * Nudges the person's phones with the same words as the inbox, in the language they read in. Only when push is
   * switched on (so a server without Firebase pays no lookup), never awaited by notify and never throwing: the inbox
   * already holds the notice, a push is only a faster way to hear of it.
   */
  private async alsoByPush(notification: Notification) {
    if (!this.push?.enabled) return;
    try {
      const recipient = await this.users.findOne({ where: { id: notification.userId } });
      const language =
        mailLanguageOf({ language: recipient?.language }) ??
        (await this.languageFor(notification.organizationId ?? recipient?.organizationId));
      await this.push.send(notification.userId, {
        id: notification.id,
        title: wordRaised(notification.titleKey, notification.titleParams, language, notification.title),
        body:
          notification.body || notification.bodyKey
            ? wordRaised(notification.bodyKey, notification.bodyParams, language, notification.body)
            : null,
        link: notification.link,
      });
    } catch {
      this.logger.warn(`Could not push the notification for ${notification.userId}`);
    }
  }

  /**
   * Delivers one, unless this event already reached this person.
   *
   * Returns the notification either way, so a caller can say what happened
   * without asking again, and never throws into the path that raised the work:
   * failing to tell somebody about a task must not stop the task being made.
   */
  async notify(request: NotificationRequest) {
    if (!request.userId || !request.title) return null;

    const existing = await this.findBySource(request);
    if (existing) return existing;

    const notification = this.notifications.create({
      userId: request.userId,
      organizationId: request.organizationId,
      kind: request.kind ?? NotificationKind.TASK_ASSIGNED,
      title: request.title,
      titleKey: request.titleKey,
      titleParams: request.titleParams ?? {},
      body: request.body ?? '',
      bodyKey: request.bodyKey,
      bodyParams: request.bodyParams ?? {},
      link: request.link ?? '/tasks',
      sourceType: request.sourceType,
      sourceId: request.sourceId,
      readAt: null,
    });

    try {
      const saved = await this.notifications.save(notification);

      await this.alsoByEmail(saved);
      void this.alsoByPush(saved);

      return saved;
    } catch (error) {
      // Two schedulers at six o'clock both passed the lookup above. Losing
      // that race means somebody else delivered it, which is the right outcome.
      if (isUniqueViolation(error)) {
        return (await this.findBySource(request)) ?? null;
      }

      this.logger.warn(`Could not deliver a notification to ${request.userId}`);
      return null;
    }
  }

  private findBySource(request: NotificationRequest) {
    if (!request.sourceType || !request.sourceId) return Promise.resolve(null);

    return this.notifications.findOne({
      where: {
        userId: request.userId,
        sourceType: request.sourceType,
        sourceId: request.sourceId,
      },
    });
  }

  /**
   * Somebody's own notifications, newest first.
   *
   * Scoped to the person asking and to nobody else: an inbox is personal, and
   * the organization is not a second key that could widen it.
   */
  findMine(user: CurrentUser, limit = 50) {
    if (!user?.id) return Promise.resolve([]);

    return this.notifications.find({
      where: { userId: user.id },
      order: { createdAt: 'DESC' },
      // ?limit=abc arrives as NaN, which would reach the query as LIMIT NaN.
      take: Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit), 1), 200) : 50,
    });
  }

  countUnread(user: CurrentUser) {
    if (!user?.id) return Promise.resolve(0);

    return this.notifications.count({ where: { userId: user.id, readAt: IsNull() } });
  }

  /**
   * Marks one read.
   *
   * Scoped by recipient in the update itself rather than by reading the row
   * first and checking: a check and then a write is a window in which the
   * identifier can belong to somebody else.
   */
  async markRead(id: string, user: CurrentUser) {
    if (!user?.id) return { id, read: false };

    const result = await this.notifications.update({ id, userId: user.id }, { readAt: new Date() });

    return { id, read: Boolean(result.affected) };
  }

  async markAllRead(user: CurrentUser) {
    if (!user?.id) return { read: 0 };

    const result = await this.notifications.update(
      { userId: user.id, readAt: IsNull() },
      { readAt: new Date() }
    );

    return { read: result.affected ?? 0 };
  }
}
