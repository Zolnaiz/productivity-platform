/** Unit test for localDay.ts: the day as the person at the screen counts it. */
import { describe, expect, it } from 'vitest';
import { dayOfStamp, daysFromToday, localDay, localTime, stampDayTime } from './localDay';

describe('the day as the person at the screen counts it', () => {
  it('reads the local calendar, not UTC’s', () => {
    // Built from local parts, so this is 07:30 wherever the test runs: in
    // Ulaanbaatar, still yesterday in UTC.
    expect(localDay(new Date(2026, 8, 28, 7, 30))).toBe('2026-09-28');
  });

  it('counts days forward and back on the same calendar', () => {
    const from = new Date(2026, 8, 28, 7, 30);

    expect(daysFromToday(3, from)).toBe('2026-10-01');
    expect(daysFromToday(-28, from)).toBe('2026-08-31');
  });
});

describe('the day a stored stamp falls on', () => {
  it('gives a moment as the local day, a plain day as written, and nothing as empty', () => {
    const moment = '2026-12-11T23:30:00.000Z';

    expect(dayOfStamp(moment)).toBe(localDay(new Date(moment)));
    expect(dayOfStamp('2026-12-11')).toBe('2026-12-11');
    expect(dayOfStamp(null)).toBe('');
    expect(dayOfStamp('not a date at all')).toBe('not a date');
  });
});

describe('the time of day', () => {
  it('is 24-hour in either language, and a stamp reads as its local day and time', () => {
    expect(localTime(new Date(2026, 11, 13, 20, 5))).toBe('20:05');
    const stamp = new Date(2026, 11, 13, 7, 30).toISOString();
    expect(stampDayTime(stamp)).toBe('2026-12-13 07:30');
    expect(stampDayTime(undefined)).toBe('');
  });
});
