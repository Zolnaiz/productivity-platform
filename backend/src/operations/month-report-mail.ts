/**
 * The monthly report sent out (PLAN_V2 M10): early each month, every manager is told how the month before went -
 * K1 on time, K2 late work, K3 5S score, K6 check-ins - with a link to the full report, in their inbox and, unless
 * they turned digests off, by e-mail (notification-prefs.ts). MonthReportMailService does the sending; these rules
 * say which month is due and what the message carries.
 */

/** Sent on any of the month's first days, so a server that was down on the 1st still sends it. */
export const SEND_WITHIN_DAYS = 5;

/** The month whose report is due today ("YYYY-MM"), or null when it is past the first days of the month. */
export const monthDue = (today: string): string | null => {
  if (Number(today.slice(8, 10)) > SEND_WITHIN_DAYS) return null;
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, '0')}`;
};

type Measure = { value: number | null } | undefined;

/** A measurement as it reads in one line: rounded, or a dash when there was nothing to count. */
const figure = (measure: Measure, digits = 0) =>
  measure && typeof measure.value === 'number' && Number.isFinite(measure.value) ? String(Number(measure.value.toFixed(digits))) : '-';

/** The message's parameters, from the month's measurements (monthly-measurements.ts). */
export const summaryParams = (
  month: string,
  measurements: { onTimeDelivery?: Measure; lateWork?: Measure; zoneAuditScore?: Measure; checkinRate?: Measure },
) => ({
  month,
  onTime: figure(measurements.onTimeDelivery),
  late: figure(measurements.lateWork),
  audit: figure(measurements.zoneAuditScore, 1),
  checkins: figure(measurements.checkinRate),
});
