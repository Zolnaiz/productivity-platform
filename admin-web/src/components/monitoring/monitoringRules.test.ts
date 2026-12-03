/** Unit test for monitoringRules.ts: an indicator's chart rows, how values read, and the status summary. */
import { describe, expect, it } from 'vitest';
import type { Indicator } from '../../services/monitoring.service';
import { chartRows, formatChange, formatValue, latestComposite, pathValue, statusCounts, valueIn } from './monitoringRules';

const indicator = (overrides: Partial<Indicator> = {}): Indicator => ({
  id: 'i1',
  name: 'On time',
  pillarId: null,
  unit: '%',
  direction: 'higher',
  source: 'on_time_rate',
  departmentId: null,
  baselinePeriod: '2026-01',
  baselineValue: 60,
  targetPeriod: '2026-07',
  targetValue: 90,
  weight: 1,
  forecastMethod: 'trend',
  series: [
    { period: '2025-12', value: null },
    { period: '2026-01', value: 60 },
    { period: '2026-02', value: 65 },
  ],
  reading: {
    latest: { period: '2026-02', value: 65 },
    change: 8.3,
    baseline: 60,
    expected: 65,
    index: 108.3,
    forecast: [
      { period: '2026-03', value: 70 },
      { period: '2026-04', value: 75 },
    ],
    atTarget: 90,
    status: 'on_track',
  },
  ...overrides,
});

describe('monitoringRules', () => {
  it('draws the path from the baseline to the target, and nothing outside it', () => {
    expect(pathValue(indicator(), '2026-01')).toBe(60);
    expect(pathValue(indicator(), '2026-04')).toBe(75);
    expect(pathValue(indicator(), '2026-07')).toBe(90);
    expect(pathValue(indicator(), '2025-12')).toBeNull();
    expect(pathValue(indicator({ targetPeriod: null }), '2026-04')).toBeNull();
  });

  it('starts at the first measured month and joins the forecast to the last actual', () => {
    const rows = chartRows(indicator());
    expect(rows.map((row) => row.period)).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
    expect(rows[1]).toMatchObject({ actual: 65, forecast: 65, simulated: null });
    expect(rows[2]).toMatchObject({ actual: null, forecast: 70 });
  });

  it('adds the what-if beside the forecast when one is tried', () => {
    const simulation = {
      indicatorId: 'i1',
      monthlyGrowth: 10,
      baseline: { forecast: [], atTarget: 90, status: 'on_track' as const },
      simulated: { forecast: [{ period: '2026-03', value: 71.5 }], atTarget: 120, status: 'achieved' as const },
      difference: [],
    };
    const rows = chartRows(indicator(), simulation);
    expect(rows[1].simulated).toBe(65);
    expect(rows[2].simulated).toBe(71.5);
    expect(rows[3].simulated).toBeNull();
  });

  it('writes values and changes as people read them', () => {
    expect(formatValue(1234567, '₮')).toBe('1,234,567 ₮');
    expect(formatValue(3.456)).toBe('3.46');
    expect(formatValue(null)).toBe('-');
    expect(formatChange(3.24)).toBe('+3.2%');
    expect(formatChange(-1)).toBe('-1.0%');
    expect(formatChange(null)).toBe('-');
  });

  it('counts statuses, finds the latest index and the month typed', () => {
    const counts = statusCounts([indicator(), indicator({ reading: { ...indicator().reading, status: 'at_risk' } })]);
    expect(counts).toMatchObject({ on_track: 1, at_risk: 1, off_track: 0 });
    expect(latestComposite([{ period: '2026-01', value: 100, coverage: 1 }, { period: '2026-02', value: null, coverage: 0 }])?.period).toBe('2026-01');
    expect(valueIn(indicator().series, '2026-02')).toBe(65);
    expect(valueIn(indicator().series, '2026-09')).toBeNull();
  });
});
