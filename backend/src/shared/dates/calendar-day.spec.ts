import { isCalendarDay } from './calendar-day';

describe('isCalendarDay', () => {
  it('takes real days', () => {
    expect(isCalendarDay('2026-12-11')).toBe(true);
    expect(isCalendarDay('2028-02-29')).toBe(true);
  });

  it('refuses days that do not exist, which the pattern alone let through', () => {
    expect(isCalendarDay('2026-02-31')).toBe(false);
    expect(isCalendarDay('2026-02-29')).toBe(false);
    expect(isCalendarDay('2026-13-01')).toBe(false);
    expect(isCalendarDay('2026-04-31')).toBe(false);
  });

  it('refuses anything that is not a bare day', () => {
    expect(isCalendarDay('2026-12-11T08:00:00Z')).toBe(false);
    expect(isCalendarDay('11/12/2026')).toBe(false);
    expect(isCalendarDay(20261211)).toBe(false);
    expect(isCalendarDay(undefined)).toBe(false);
  });
});

describe('@IsCalendarDay and strict date strings on a DTO', () => {
  // Imported here so the decorator is checked the way the ValidationPipe runs it.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { validateSync, IsDateString, IsOptional } = require('class-validator');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { IsCalendarDay } = require('./is-calendar-day.decorator');

  class Body {
    @IsCalendarDay()
    day!: string;

    @IsOptional()
    @IsDateString({ strict: true })
    at?: string;
  }

  const errorsFor = (values: Partial<Body>) =>
    validateSync(Object.assign(new Body(), values)).map((error: { property: string }) => error.property);

  it('refuses a day that does not exist, in either form', () => {
    expect(errorsFor({ day: '2026-02-31' })).toEqual(['day']);
    expect(errorsFor({ day: '2026-02-27', at: '2026-02-31T08:00:00Z' })).toEqual(['at']);
  });

  it('takes real days and timestamps', () => {
    expect(errorsFor({ day: '2026-02-27', at: '2026-02-27T08:00:00.000Z' })).toEqual([]);
  });
});
