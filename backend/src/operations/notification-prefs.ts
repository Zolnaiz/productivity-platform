/**
 * Which notifications also go by e-mail, per person (PLAN_V2 §2: "хүн бүр сувгаа сонгоно"). The inbox in the app
 * always receives everything: it is the record, and what was read when stays there. E-mail is the channel a person
 * may turn off, by kind - except the kinds that must reach somebody, a request waiting for their decision and a
 * directive from the top, which always go out.
 *
 * Pure functions; NotificationsService asks `emailWanted` before e-mailing, the profile keeps the choices
 * (person_profiles.notification_email), and notification-prefs.spec.ts states the rules.
 */

export type NotificationCategory = 'tasks' | 'reviews' | 'requests' | 'directives' | 'digests' | 'quality' | 'other';

export const CATEGORIES: NotificationCategory[] = ['tasks', 'reviews', 'requests', 'directives', 'digests', 'quality', 'other'];

/** Must reach the person: their e-mail cannot be turned off. */
export const MUST_REACH: NotificationCategory[] = ['requests', 'directives'];

/** The category of a notification, from what raised it (its sourceType) and its kind. */
export const categoryOf = (sourceType?: string | null, kind?: string | null): NotificationCategory => {
  if (kind === 'daily_digest' || kind === 'team_digest') return 'digests';
  switch (sourceType) {
    case 'work_task':
    case 'work_task_ready':
      return 'tasks';
    case 'work_task_review':
      return 'reviews';
    case 'approval_request':
      return 'requests';
    case 'directive':
      return 'directives';
    case 'daily_digest':
    case 'team_digest':
    case 'month_report':
    case 'weekly_checkin':
      return 'digests';
    case 'audit_run':
    case 'red_tag':
    case 'five_s_improvement':
    case 'idea':
      return 'quality';
    default:
      return 'other';
  }
};

/** Whether this person wants this category by e-mail: yes unless they turned it off, always for MUST_REACH. */
export const emailWanted = (prefs: Record<string, unknown> | null | undefined, category: NotificationCategory) =>
  MUST_REACH.includes(category) || prefs?.[category] !== false;

/** The choices as stored: a boolean per category a person may change; anything else is dropped. */
export const cleanPrefs = (input: unknown): Partial<Record<NotificationCategory, boolean>> => {
  const raw = (input ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    CATEGORIES.filter((category) => !MUST_REACH.includes(category) && typeof raw[category] === 'boolean').map((category) => [
      category,
      raw[category] as boolean,
    ]),
  );
};

/** Every category with its current choice and whether it can be changed, for the settings screens. */
export const describePrefs = (prefs: Record<string, unknown> | null | undefined) =>
  CATEGORIES.map((category) => ({ category, email: emailWanted(prefs, category), locked: MUST_REACH.includes(category) }));
