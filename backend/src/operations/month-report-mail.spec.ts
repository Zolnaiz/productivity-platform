/** Unit tests for month-report-mail.ts: which month's report goes out, and what the message says. */
import { categoryOf } from './notification-prefs';
import { monthDue, summaryParams } from './month-report-mail';

describe('monthly report sent out', () => {
  it('is due in the first five days of a month, for the month before, across the new year', () => {
    expect(monthDue('2026-12-01')).toBe('2026-11');
    expect(monthDue('2026-12-05')).toBe('2026-11');
    expect(monthDue('2026-12-06')).toBeNull();
    expect(monthDue('2027-01-02')).toBe('2026-12');
  });

  it('rounds each figure and shows a dash for one with nothing to count; it is a digest', () => {
    expect(
      summaryParams('2026-11', {
        onTimeDelivery: { value: 82.46 },
        lateWork: { value: 3 },
        zoneAuditScore: { value: 4.25 },
        checkinRate: { value: null },
      }),
    ).toEqual({ month: '2026-11', onTime: '82', late: '3', audit: '4.3', checkins: '-' });
    expect(categoryOf('month_report')).toBe('digests');
  });
});
