/**
 * A calendar day as the person at the screen counts it, as YYYY-MM-DD.
 *
 * `toISOString().slice(0, 10)` is the UTC date, and Ulaanbaatar is eight hours
 * ahead of it: a work log written up at half past seven in the morning was
 * dated yesterday, and so was every goal, expense and note of the early shift.
 */
export const localDay = (moment: Date = new Date()): string => {
  const two = (value: number) => String(value).padStart(2, '0');

  return `${moment.getFullYear()}-${two(moment.getMonth() + 1)}-${two(moment.getDate())}`;
};

/**
 * The day a stored stamp falls on, as the person at the screen counts it.
 *
 * The server stamps moments (createdAt, completedAt) in UTC; sliced, one made
 * before 08:00 in Ulaanbaatar reads as the day before. A plain day (a due
 * date) is already a calendar day and is given as written; nothing gives ''.
 */
export const dayOfStamp = (stamp?: string | null): string => {
  if (!stamp) return '';
  if (stamp.length <= 10) return stamp;
  const moment = new Date(stamp);
  return Number.isNaN(moment.getTime()) ? stamp.slice(0, 10) : localDay(moment);
};

/**
 * The calendar month, YYYY-MM, as the person at the screen counts it. In UTC,
 * the first of the month before eight in the morning in Ulaanbaatar was still
 * last month.
 */
export const localMonth = (moment: Date = new Date()): string => localDay(moment).slice(0, 7);

/** The local day `days` from today; negative for the past. */
export const daysFromToday = (days: number, from: Date = new Date()): string => {
  const moment = new Date(from);
  moment.setDate(moment.getDate() + days);

  return localDay(moment);
};

/**
 * The time of day, 24-hour HH:MM, as Mongolia writes it in either language.
 * `toLocaleTimeString([])` followed the browser instead: "08:21 PM" in the
 * middle of a Mongolian page.
 */
export const localTime = (moment: Date = new Date()): string => {
  const two = (value: number) => String(value).padStart(2, '0');

  return `${two(moment.getHours())}:${two(moment.getMinutes())}`;
};

/** A stored moment as its local day and time, "YYYY-MM-DD HH:MM"; nothing gives ''. */
export const stampDayTime = (stamp?: string | null): string => {
  if (!stamp) return '';
  const moment = new Date(stamp);
  return Number.isNaN(moment.getTime()) ? stamp : `${localDay(moment)} ${localTime(moment)}`;
};
