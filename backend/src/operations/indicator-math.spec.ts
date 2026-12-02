/** Unit tests for indicator-math.ts: the M&E arithmetic, checked against values worked out by hand or in Excel. */
import {
  addMonths,
  cagr,
  compositeIndex,
  forecast,
  gapIndex,
  growth,
  indexAgainstBaseline,
  leastSquares,
  monthRange,
  symmetricChange,
  trajectory,
  twoTailedP,
} from './indicator-math';

describe('indicator maths', () => {
  it('counts months across a year end', () => {
    expect(addMonths('2026-11', 3)).toBe('2027-02');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(monthRange('2026-11', '2027-01')).toEqual(['2026-11', '2026-12', '2027-01']);
    expect(monthRange('2027-01', '2026-12')).toEqual([]);
  });

  it('works out growth, compound growth and symmetric change, and says nothing without data', () => {
    expect(growth(100, 110)).toBeCloseTo(10);
    expect(growth(0, 5)).toBeNull();
    expect(growth(null, 5)).toBeNull();
    // Excel: =RRI(2, 100, 121) = 10%.
    expect(cagr(100, 121, 2)).toBeCloseTo(10);
    expect(symmetricChange(100, 50)).toBeCloseTo(symmetricChange(50, 100) as number);
    expect(symmetricChange(100, 50)).toBeCloseTo(66.67, 1);
    expect(symmetricChange(0, 0)).toBeNull();
  });

  it('forecasts a trend that starts from the last actual (the level shift)', () => {
    // A steady +2 a month, except the last month landed 3 above the line.
    const series = [
      { period: '2026-01', value: 10 },
      { period: '2026-02', value: 12 },
      { period: '2026-03', value: 14 },
      { period: '2026-04', value: null },
      { period: '2026-05', value: 21 },
    ];
    const ahead = forecast(series, '2026-07', 'trend') ?? [];
    expect(ahead.map((point) => point.period)).toEqual(['2026-06', '2026-07']);
    // It continues from 21, not from the line's own value at May.
    expect(ahead[0].value as number).toBeGreaterThan(21);
    expect((ahead[1].value as number) - (ahead[0].value as number)).toBeCloseTo((ahead[0].value as number) - 21);
  });

  it('forecasts by compound growth, takes a what-if growth, and refuses to guess from two points', () => {
    const series = [
      { period: '2026-01', value: 100 },
      { period: '2026-02', value: 110 },
      { period: '2026-03', value: 121 },
    ];
    expect(forecast(series, '2026-04', 'growth')?.[0].value).toBeCloseTo(133.1);
    expect(forecast(series, '2026-05', 'trend', 0)?.map((point) => point.value)).toEqual([121, 121]);
    expect(forecast(series.slice(0, 2), '2026-05')).toBeNull();
    expect(forecast(series.slice(0, 2), '2026-04', 'trend', 5)?.[0].value).toBeCloseTo(115.5);
    expect(forecast([], '2026-05')).toBeNull();
  });

  it('draws the path from a baseline to a target', () => {
    const baseline = { period: '2026-01', value: 60 };
    const target = { period: '2026-11', value: 80 };
    expect(trajectory(baseline, target, '2026-06')).toBeCloseTo(70);
    expect(trajectory(baseline, target, '2026-12')).toBeNull();
    expect(trajectory(null, target, '2026-06')).toBeNull();
  });

  it('indexes against a baseline either way, and weights a composite by what was measured', () => {
    expect(indexAgainstBaseline(120, 100, true)).toBeCloseTo(120);
    // Fewer days late is better: 10 → 8 is an improvement to 125.
    expect(indexAgainstBaseline(8, 10, false)).toBeCloseTo(125);
    expect(indexAgainstBaseline(5, 0, true)).toBeNull();
    const composite = compositeIndex([
      { index: 120, weight: 2 },
      { index: 90, weight: 1 },
      { index: null, weight: 1 },
    ]);
    expect(composite?.value).toBeCloseTo(110);
    expect(composite?.coverage).toBeCloseTo(0.75);
    expect(compositeIndex([{ index: 500, weight: 1 }])?.value).toBe(200);
    expect(compositeIndex([{ index: null, weight: 1 }])).toBeNull();
  });

  it('puts the best at 100 in a gap index', () => {
    expect(gapIndex([{ key: 'a', value: 50 }, { key: 'b', value: 100 }, { key: 'c', value: null }])).toEqual([
      { key: 'a', index: 50 },
      { key: 'b', index: 100 },
      { key: 'c', index: null },
    ]);
    expect(gapIndex([{ key: 'a', value: 4 }, { key: 'b', value: 2 }], false)[0].index).toBe(50);
  });

  it('gives p-values as Excel T.DIST.2T does', () => {
    // =T.DIST.2T(2.228, 10) ≈ 0.05; =T.DIST.2T(1, 5) ≈ 0.3632.
    expect(twoTailedP(2.228, 10)).toBeCloseTo(0.05, 3);
    expect(twoTailedP(1, 5)).toBeCloseTo(0.3632, 3);
    expect(twoTailedP(1, 0)).toBeNull();
  });

  it('fits least squares like LINEST, and refuses too few observations or collinear variables', () => {
    // y = 1 + 2x exactly, plus a little noise on one point.
    const x = [1, 2, 3, 4, 5, 6];
    const y = [3, 5, 7, 9, 11, 13.5];
    const fit = leastSquares(y, [{ name: 'x', values: x }]);
    expect(fit?.n).toBe(6);
    expect(fit?.coefficients[1].name).toBe('x');
    // Excel =LINEST(y, x): slope 2.0714, intercept 0.8333.
    expect(fit?.coefficients[1].estimate).toBeCloseTo(2.0714, 3);
    expect(fit?.coefficients[0].estimate).toBeCloseTo(0.8333, 3);
    expect(fit?.rSquared).toBeGreaterThan(0.99);
    expect(fit?.coefficients[1].p as number).toBeLessThan(0.001);

    expect(leastSquares([1, 2, 3], [{ name: 'x', values: [1, 2, 3] }])).toBeNull();
    expect(leastSquares(y, [{ name: 'a', values: x }, { name: 'b', values: x.map((value) => value * 2) }])).toBeNull();
  });
});
