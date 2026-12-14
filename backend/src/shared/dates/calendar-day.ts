/**
 * Whether text is a real calendar day, written YYYY-MM-DD.
 *
 * The pattern alone lets 2026-02-31 through: JavaScript reads it as 3 March,
 * and PostgreSQL then refuses it in a `date` column, so the caller got a
 * server error instead of being told the day was wrong. Writing the parsed
 * day back out and comparing catches every impossible date.
 *
 * Used wherever a day arrives from a client: leave, check-ins, the calendar,
 * workload and the weekly measurements.
 */
export const isCalendarDay = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
