/**
 * Leave and capacity (PLAN_V2 M12 "чөлөө, амралтын календарь"): a person on leave has fewer hours this week, so their
 * workload is weighed against what they can actually do - three days off out of five leaves two fifths of the week.
 * The week is the workload's horizon (workload.ts HORIZON_DAYS, today and the six days after); weekends never count.
 *
 * Pure functions; LeaveService keeps the entries (leave_entries) and gives WorkloadService, PeopleService and the
 * approval matrix the reduced capacity; leave.spec.ts states the rules.
 */
import { HORIZON_DAYS } from './workload';

export const LEAVE_KINDS = ['vacation', 'sick', 'training', 'other'] as const;
export type LeaveKind = (typeof LEAVE_KINDS)[number];

/** One entry is at most a year; longer absences are a change of capacity on the profile, not leave. */
export const MAX_LEAVE_DAYS = 366;

export interface LeaveSpan {
  startsOn: string;
  endsOn: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));
const toTime = (day: string) => Date.parse(`${day.slice(0, 10)}T00:00:00Z`);

export const addDays = (day: string, days: number) => new Date(toTime(day) + days * DAY_MS).toISOString().slice(0, 10);

/** Monday to Friday. */
export const isWorkingDay = (day: string) => {
  const weekday = new Date(toTime(day)).getUTCDay();
  return weekday !== 0 && weekday !== 6;
};

/** Why an entry cannot be saved - the field at fault - or null when it can. */
export const leaveRefusal = (input: { startsOn?: unknown; endsOn?: unknown; kind?: unknown }): string | null => {
  if (!isDay(input.startsOn)) return 'startsOn';
  if (!isDay(input.endsOn) || input.endsOn < input.startsOn) return 'endsOn';
  if ((toTime(input.endsOn) - toTime(input.startsOn)) / DAY_MS + 1 > MAX_LEAVE_DAYS) return 'endsOn';
  if (!LEAVE_KINDS.includes(input.kind as LeaveKind)) return 'kind';
  return null;
};

/** Whether two entries share a day: one person is not on leave twice at once. */
export const overlaps = (a: LeaveSpan, b: LeaveSpan) => a.startsOn.slice(0, 10) <= b.endsOn.slice(0, 10) && b.startsOn.slice(0, 10) <= a.endsOn.slice(0, 10);

/** Whether `day` falls inside any of the entries. */
export const awayOn = (spans: LeaveSpan[], day: string) =>
  spans.some((span) => span.startsOn.slice(0, 10) <= day && day <= span.endsOn.slice(0, 10));

/** Working days from `from` to `to` (inclusive) that some entry covers, each counted once. */
export const workingDaysOff = (spans: LeaveSpan[], from: string, to: string) => {
  let off = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) if (isWorkingDay(day) && awayOn(spans, day)) off += 1;
  return off;
};

/**
 * The hours a person has in the workload week, after leave: their weekly hours times the share of the week's
 * working days they are not away, to one decimal. All week away is 0 - the same as "away" in the approval matrix.
 */
export const capacityWithLeave = (weeklyHours: number, spans: LeaveSpan[], today: string) => {
  if (!spans.length) return weeklyHours;
  const last = addDays(today, HORIZON_DAYS - 1);
  let working = 0;
  for (let day = today; day <= last; day = addDays(day, 1)) if (isWorkingDay(day)) working += 1;
  if (!working) return weeklyHours;
  const off = workingDaysOff(spans, today, last);
  return Math.round(((weeklyHours * (working - off)) / working) * 10) / 10;
};
