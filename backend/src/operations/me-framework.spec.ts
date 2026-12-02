/** Unit tests for me-framework.ts: indicators, their readings, what-ifs, composites and relationships. */
import { addMonths, monthRange } from './indicator-math';
import {
  cleanIndicator,
  cleanPillar,
  compositeSeries,
  IndicatorDefinition,
  MIN_OBSERVATIONS,
  readIndicator,
  relationship,
  seriesMonths,
  simulateIndicator,
} from './me-framework';

const indicator = (over: Partial<IndicatorDefinition> = {}): IndicatorDefinition => ({
  id: 'i1',
  name: 'On-time delivery',
  unit: '%',
  direction: 'higher',
  source: 'on_time_rate',
  weight: 1,
  forecastMethod: 'trend',
  baselinePeriod: '2026-01',
  baselineValue: 60,
  targetPeriod: '2026-12',
  targetValue: 82,
  ...over,
});

/** A month per value from 2026-01. */
const series = (...values: Array<number | null>) => values.map((value, index) => ({ period: addMonths('2026-01', index), value }));

describe('M&E framework', () => {
  it('cleans a pillar and an indicator, and names the field that is wrong', () => {
    expect(cleanPillar({ name: ' Delivery ', position: 3 })).toEqual({ name: 'Delivery', description: '', position: 3 });
    expect(cleanPillar({ name: 'x' })).toEqual({ invalid: 'name' });

    const clean = cleanIndicator({ name: 'Days late', source: 'late_days', departmentId: 'd1' });
    // Less is better for days late, and a report measure is the organisation's, not a department's.
    expect(clean).toMatchObject({ direction: 'lower', departmentId: null, weight: 1, forecastMethod: 'trend' });
    expect(cleanIndicator({ name: 'Sales', source: 'manual', departmentId: 'd1' })).toMatchObject({ departmentId: 'd1' });
    expect(cleanIndicator({ name: 'Sales', source: 'guess' })).toEqual({ invalid: 'source' });
    expect(cleanIndicator({ name: 'Sales', source: 'manual', targetPeriod: '2026-12' })).toEqual({ invalid: 'target' });
    expect(cleanIndicator({ name: 'Sales', source: 'manual', baselinePeriod: '2026-06', targetPeriod: '2026-03', targetValue: 1 })).toEqual({
      invalid: 'targetPeriod',
    });
    expect(cleanIndicator({ name: 'Sales', source: 'manual', weight: 101 })).toEqual({ invalid: 'weight' });
  });

  it('reads an indicator on its path as on track, with growth and an index against the baseline', () => {
    const reading = readIndicator(indicator(), series(60, 62, 64, 66, 68));
    expect(reading.status).toBe('on_track');
    expect(reading.latest).toEqual({ period: '2026-05', value: 68 });
    expect(reading.change).toBeCloseTo(3.03, 1);
    expect(reading.expected).toBeCloseTo(68);
    expect(reading.index).toBeCloseTo(113.3, 1);
    expect(reading.forecast[reading.forecast.length - 1].period).toBe('2026-12');
    expect(reading.atTarget).toBeCloseTo(82);
  });

  it('says at risk when behind the path though the forecast gets there, off track when it does not', () => {
    // Behind the path now (67 < 68), but the trend - 2.4 a month - carries it from 67 to 83.8 by December.
    expect(readIndicator(indicator(), series(58, 56, 58, 62, 67)).status).toBe('at_risk');
    // Flat: the forecast never reaches 82.
    expect(readIndicator(indicator(), series(60, 61, 60, 61, 60)).status).toBe('off_track');
    // Already there.
    expect(readIndicator(indicator(), series(60, 70, 85)).status).toBe('achieved');
    // Fewer days late is better: 3 against a target of 4 is achieved.
    expect(readIndicator(indicator({ direction: 'lower', baselineValue: 8, targetValue: 4 }), series(8, 6, 3)).status).toBe('achieved');
  });

  it('says what it can without a target or data', () => {
    expect(readIndicator(indicator({ targetPeriod: null, targetValue: null }), series(1, 2, 3)).status).toBe('no_target');
    const none = readIndicator(indicator(), series(null, null));
    expect(none.status).toBe('no_data');
    expect(none.forecast).toEqual([]);
    // The baseline read from the series when none was typed.
    expect(readIndicator(indicator({ baselineValue: null }), series(50, 55)).baseline).toBe(50);
  });

  it('sets a what-if beside the forecast, with the difference month by month', () => {
    const result = simulateIndicator(indicator(), series(60, 61, 60, 61, 60), 5);
    expect(result.baseline.status).toBe('off_track');
    // 5% a month takes 60 to 84.4 by December: it would get there, though it is behind the path today.
    expect(result.simulated.atTarget as number).toBeGreaterThan(82);
    expect(result.simulated.status).toBe('at_risk');
    const june = result.difference.find((point) => point.period === '2026-06');
    // 60 × 1.05 = 63 against the flat trend's ≈ 60.4.
    expect(june?.value as number).toBeGreaterThan(2);
    expect(result.difference.map((point) => point.period)).toEqual(monthRange('2026-06', '2026-12'));
  });

  it('weights a composite index against each baseline, month by month', () => {
    const composite = compositeSeries(
      [
        { indicator: indicator({ id: 'a', weight: 3, baselineValue: 50 }), series: series(50, 60) },
        { indicator: indicator({ id: 'b', weight: 1, direction: 'lower', baselineValue: 10 }), series: series(10, null) },
      ],
      ['2026-01', '2026-02', '2026-03'],
    );
    expect(composite[0]).toEqual({ period: '2026-01', value: 100, coverage: 1 });
    // February: only "a" measured, at 120.
    expect(composite[1]).toEqual({ period: '2026-02', value: 120, coverage: 0.75 });
    expect(composite[2]).toEqual({ period: '2026-03', value: null, coverage: 0 });
  });

  it('reports a relationship only from MIN_OBSERVATIONS months', () => {
    const months = MIN_OBSERVATIONS + 2;
    const x = series(...Array.from({ length: months }, (_, i) => 10 + i));
    const y = series(...Array.from({ length: months }, (_, i) => 5 + 2 * (10 + i) + (i % 2 ? 0.5 : -0.5)));
    const fit = relationship({ name: 'y', series: y }, [{ name: 'x', series: x }]);
    expect(fit.observations).toBe(months);
    expect(fit.regression?.coefficients[1].estimate).toBeCloseTo(2, 1);

    const short = relationship({ name: 'y', series: y.slice(0, 5) }, [{ name: 'x', series: x }]);
    expect(short).toEqual({ observations: 5, regression: null });
  });

  it('reads at most two years back', () => {
    expect(seriesMonths('2026-12')).toHaveLength(24);
    expect(seriesMonths('2026-12', '2026-10')).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(seriesMonths('2026-12', '2020-01')[0]).toBe('2025-01');
  });
});
