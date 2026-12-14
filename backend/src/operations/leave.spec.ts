// Leave and capacity (leave.ts).
import { awayOn, capacityWithLeave, leaveRefusal, overlaps, workingDaysOff } from './leave';

// 2026-11-30 is a Monday.
const MONDAY = '2026-11-30';

describe('leave', () => {
  it('refuses missing or reversed dates, a year and a day, and an unknown kind', () => {
    expect(leaveRefusal({ startsOn: MONDAY, endsOn: MONDAY, kind: 'vacation' })).toBeNull();
    expect(leaveRefusal({ startsOn: 'soon', endsOn: MONDAY, kind: 'vacation' })).toBe('startsOn');
    // A day that does not exist was read as 3 March and then refused by the database as a server error.
    expect(leaveRefusal({ startsOn: '2026-02-27', endsOn: '2026-02-31', kind: 'vacation' })).toBe('endsOn');
    expect(leaveRefusal({ startsOn: MONDAY, endsOn: '2026-11-29', kind: 'vacation' })).toBe('endsOn');
    expect(leaveRefusal({ startsOn: '2026-01-01', endsOn: '2027-01-02', kind: 'vacation' })).toBe('endsOn');
    expect(leaveRefusal({ startsOn: MONDAY, endsOn: MONDAY, kind: 'holiday' })).toBe('kind');
  });

  it('counts only working days, each once even when entries overlap', () => {
    const spans = [
      { startsOn: '2026-11-27', endsOn: '2026-12-01' },
      { startsOn: '2026-12-01', endsOn: '2026-12-01' },
    ];
    // Fri 27, Mon 30, Tue 1 - the weekend between does not count.
    expect(workingDaysOff(spans, '2026-11-27', '2026-12-04')).toBe(3);
    expect(awayOn(spans, '2026-11-28')).toBe(true);
    expect(awayOn(spans, '2026-12-02')).toBe(false);
    expect(overlaps(spans[0], spans[1])).toBe(true);
    expect(overlaps(spans[0], { startsOn: '2026-12-02', endsOn: '2026-12-03' })).toBe(false);
  });

  it('takes the days away out of the week’s hours', () => {
    expect(capacityWithLeave(40, [], MONDAY)).toBe(40);
    // Three of the five working days away.
    expect(capacityWithLeave(40, [{ startsOn: MONDAY, endsOn: '2026-12-02' }], MONDAY)).toBe(16);
    // The whole week away: nothing left, which the approval matrix reads as "away".
    expect(capacityWithLeave(30, [{ startsOn: '2026-11-28', endsOn: '2026-12-08' }], MONDAY)).toBe(0);
    // Leave outside the week changes nothing.
    expect(capacityWithLeave(40, [{ startsOn: '2026-12-14', endsOn: '2026-12-18' }], MONDAY)).toBe(40);
  });
});
