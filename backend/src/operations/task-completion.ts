/**
 * When a task was finished, and which month that puts it in.
 *
 * A report is a statement about a month. Reading a task's status today to
 * answer it meant the answer kept changing: work finished in April counted
 * towards March because it had been due in March, and a task reopened in May
 * disappeared from a March report somebody had already handed in.
 */

interface CompletableTask {
  status?: string;
  completedAt?: Date | string | null;
  dueDate?: Date | string | null;
  createdAt?: Date | string | null;
}

/**
 * The organization's clock, as an IANA zone.
 *
 * Months are counted on it rather than on UTC. Ulaanbaatar is eight hours
 * ahead, so work finished at seven in the morning on the first of October is
 * still the thirtieth of September in UTC — and a plant's early shift would
 * have had its first morning's work credited to the month before.
 */
export const organizationTimeZone = () => process.env.APP_TIME_ZONE || 'Asia/Ulaanbaatar';

/*
 * One formatter per time zone, made once. Building an Intl.DateTimeFormat is
 * far dearer than using one: made per call, it was most of the monthly
 * report's time - about a second for 10,000 records (docs/RESULTS.md).
 */
const dayFormatters = new Map<string, Intl.DateTimeFormat>();

/** The calendar day of a moment in a time zone, as YYYY-MM-DD. */
export const dayIn = (timeZone: string, moment: Date) => {
  let formatter = dayFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    dayFormatters.set(timeZone, formatter);
  }
  return formatter.format(moment);
};

/**
 * Today, on the organization's calendar.
 *
 * What the server fills in when a client says nothing: a work log's day, a
 * clock entry's, the day an area was cleaned. Taken in UTC, anything done in
 * Ulaanbaatar before eight in the morning was filed under yesterday.
 */
export const todayIn = (timeZone = organizationTimeZone(), moment = new Date()) => dayIn(timeZone, moment);

const dateOnly = /^\d{4}-\d{2}-\d{2}$/;

/**
 * YYYY-MM for a date, whether it arrived as a Date or as stored text.
 *
 * A plain date — a work log's day, a due date — is already a calendar day and
 * is read as written. A moment — when a task was finished, when an audit was
 * saved — is placed on the organization's calendar first.
 */
export const monthOf = (value?: Date | string | null, timeZone = organizationTimeZone()): string | undefined => {
  if (!value) return undefined;
  if (typeof value === 'string' && dateOnly.test(value)) return value.slice(0, 7);

  const moment = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(moment.getTime())) return String(value).slice(0, 7);

  return dayIn(timeZone, moment).slice(0, 7);
};

/**
 * YYYY-MM-DD for a date, by the same rule as monthOf: a plain date is read as
 * written, a moment is placed on the organization's calendar first. Undefined
 * when there is nothing usable. What the pilot's weekly table places records by.
 */
export const dayOf = (value?: Date | string | null, timeZone = organizationTimeZone()): string | undefined => {
  if (!value) return undefined;
  if (typeof value === 'string' && dateOnly.test(value)) return value;

  const moment = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(moment.getTime())) return undefined;

  return dayIn(timeZone, moment);
};

/**
 * Finished by the day it was due, both on the organization's calendar.
 *
 * The one reading of "on time" for the credit rules (development.service),
 * the on-time KPI (performance.service) and the team page (people.service):
 * a task finished at 07:00 on its due day in Ulaanbaatar is still the day
 * before in UTC, and one finished at 07:00 the next day is its due day. False
 * when either day is missing.
 */
export const finishedOnTime = (task: CompletableTask, timeZone?: string) => {
  const finished = dayOf(task.completedAt, timeZone);
  const due = dayOf(task.dueDate, timeZone);
  return Boolean(finished && due && finished <= due);
};

/** The month a task was planned for: when it is due, or when it was raised. */
export const plannedMonth = (task: CompletableTask, timeZone?: string) =>
  monthOf(task.dueDate || task.createdAt, timeZone);

/**
 * The month a task was finished in, or nothing if it is not finished.
 *
 * A task finished before the date was kept has only its plan to go by. That
 * is what every report said about it until now, so it keeps saying it —
 * guessing a better month from `updated_at` would rewrite reports people have
 * already read, which is the fault this exists to end.
 */
export const completionMonth = (task: CompletableTask, timeZone?: string): string | undefined => {
  if (task.status !== 'done') return undefined;

  return task.completedAt ? monthOf(task.completedAt, timeZone) : plannedMonth(task, timeZone);
};

/** Whether a task was finished by the end of `month` — the question a month's rate asks. */
export const doneByEndOf = (task: CompletableTask, month: string, timeZone?: string) => {
  const finished = completionMonth(task, timeZone);

  return Boolean(finished && finished <= month);
};

/**
 * Records the moment a task became done, and forgets it when it stops being.
 *
 * Only on the transition: saving a finished task again for an unrelated edit
 * must not move its completion into this month.
 */
export const stampCompletion = (task: CompletableTask, statusBefore: string | undefined, now = new Date()) => {
  if (task.status !== 'done') {
    task.completedAt = null;
    return;
  }

  // A legacy row saved while done keeps no date, and so keeps its plan month,
  // rather than taking today's — for the reason `completionMonth` gives.
  if (statusBefore !== 'done') task.completedAt = now;
};

/** The payload without a completion date: the server sets it, never the caller. */
export const withoutCompletionDate = <T extends { completedAt?: unknown }>(payload: T): T => {
  const safe = { ...payload };
  delete safe.completedAt;

  return safe;
};
