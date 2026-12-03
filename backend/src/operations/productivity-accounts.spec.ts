/** Unit tests for productivity-accounts.ts and national-benchmark.ts: output against hours and people. */
import { compareWithSector, nationalProductivity } from './national-benchmark';
import { annualPerPersonMillion, cleanOutput, productivityAccounts } from './productivity-accounts';

describe('productivity accounts', () => {
  const accounts = productivityAccounts({
    departments: [{ id: 'sales' }, { id: 'plant' }, { id: 'office' }],
    members: new Map([
      ['sales', 4],
      ['plant', 10],
      ['office', 2],
    ]),
    hours: new Map([
      ['sales|2026-10', 400],
      ['plant|2026-10', 1600],
      ['sales|2026-11', 400],
      ['plant|2026-11', 1600],
      ['office|2026-11', 300],
    ]),
    outputs: [
      { departmentId: 'sales', period: '2026-10', output: 20_000_000 },
      { departmentId: 'plant', period: '2026-10', output: 48_000_000, payroll: 12_000_000 },
      { departmentId: 'sales', period: '2026-11', output: 24_000_000 },
      { departmentId: 'plant', period: '2026-11', output: 48_000_000 },
      { departmentId: 'office', period: '2026-11', output: 9_000_000 },
    ],
    months: ['2026-10', '2026-11'],
  });
  const row = (departmentId: string, period: string) => accounts.rows.find((item) => item.departmentId === departmentId && item.period === period);

  it('divides output by hours and people, with the payroll share and the share of output', () => {
    expect(row('plant', '2026-10')).toMatchObject({ perHour: 30_000, perPerson: 4_800_000, payrollShare: 25, shareOfOutput: 70.6 });
    expect(row('sales', '2026-10')?.perHour).toBe(50_000);
  });

  it('grows output per hour month on month, and ranks against the best department at 100', () => {
    expect(row('sales', '2026-11')?.perHourGrowth).toBe(20);
    expect(row('sales', '2026-11')?.gapIndex).toBe(100);
    expect(row('plant', '2026-11')?.gapIndex).toBe(50);
    // Two people: shown, but not ranked (hr-analytics MIN_GROUP).
    expect(row('office', '2026-11')).toMatchObject({ perHour: 30_000, small: true, gapIndex: null });
    expect(row('office', '2026-10')).toMatchObject({ output: null, perHour: null });
  });

  it('totals the organisation from the departments that reported, and annualises output per person', () => {
    const november = accounts.organisation.find((month) => month.period === '2026-11');
    expect(november).toMatchObject({ output: 81_000_000, hours: 2300, people: 16, departmentsReported: 3 });
    expect(november?.perHour).toBe(35_217);
    // October: 68M from 14 people; November: 81M from 16. Mean per person a month × 12, in million ₮.
    expect(annualPerPersonMillion(accounts.organisation)).toBeCloseTo(((68 / 14 + 81 / 16) / 2) * 12, 1);
    expect(annualPerPersonMillion([{ perPerson: null }])).toBeNull();
  });

  it('takes a typed output and refuses one that is not a number', () => {
    expect(cleanOutput({ output: '1500000', payroll: '', note: ' Q4 ' })).toEqual({ output: 1_500_000, payroll: null, note: 'Q4' });
    expect(cleanOutput({ output: -1 })).toEqual({ invalid: 'output' });
    expect(cleanOutput({})).toEqual({ invalid: 'output' });
    expect(cleanOutput({ output: 1, payroll: 'x' })).toEqual({ invalid: 'payroll' });
  });
});

describe('national benchmark', () => {
  it('reads a sector for a year, clamped to the model’s years, and says when it is a forecast', () => {
    expect(nationalProductivity('C', 2024)).toMatchObject({ value: 16.57, forecast: false, clamped: false });
    expect(nationalProductivity('C', 2030)).toMatchObject({ value: 20.56, forecast: true });
    expect(nationalProductivity('C', 2040)).toMatchObject({ year: 2035, value: 23.59, clamped: true });
    expect(nationalProductivity('total', 2035)?.value).toBe(25.61);
    expect(nationalProductivity('Z', 2026)).toBeNull();
  });

  it('sets the organisation beside its sector as a ratio, 100 = the national figure', () => {
    expect(compareWithSector('J', 2026, 64.94)).toMatchObject({ value: 32.47, ratio: 200 });
    expect(compareWithSector('J', 2026, null)?.ratio).toBeNull();
    expect(compareWithSector(null, 2026, 10)).toBeNull();
  });
});
