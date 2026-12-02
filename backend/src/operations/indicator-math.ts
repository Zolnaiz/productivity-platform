/**
 * The arithmetic of monitoring and evaluation (M&E), on monthly series: growth, compound growth, a forecast fitted
 * to the last real value, the path from a baseline to a target, composite and gap indices, and least squares with
 * p-values. Pure functions; the data comes from me.service.ts.
 *
 * Taken from the national productivity M&E model built for the Mongolian Productivity Organization (EU-ERA, 2026,
 * "MnE - full model"), scaled down from a country's sectors and years to an organisation's departments and months:
 *   - growth and CAGR are its `RRI(n, pv, fv)`;
 *   - the forecast is moved so it starts from the last real value (its "level shift", Output!R8 = D8 + Q8), so a
 *     model's error shows as a different slope rather than a jump between the last actual and the first forecast;
 *   - composite indices are weighted sums with the baseline period = 100 (its Data!P363/P364), gap indices put the
 *     best department at 100 (its P507 = P320/P302*100);
 *   - least squares is its LINEST, with two-tailed p-values from Student's t (its T.DIST.2T).
 * Unlike the workbook, every assumption is an argument here rather than hidden inside a cell's formula.
 *
 * "No data" is never 0: every function returns null when it cannot say, as the monthly report does.
 */

/** A value of a monthly series; null where nothing was measured. */
export interface Point {
  period: string;
  value: number | null;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export const isMonth = (value: unknown): value is string => typeof value === 'string' && MONTH.test(value);

/** Months since year 0, so two periods can be subtracted. */
export const monthIndex = (period: string) => Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7)) - 1;

export const addMonths = (period: string, months: number) => {
  const index = monthIndex(period) + months;
  return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}`;
};

/** Every month from `from` to `to`, both included; empty when `to` is before `from`. */
export const monthRange = (from: string, to: string) => {
  const months: string[] = [];
  for (let index = monthIndex(from); index <= monthIndex(to); index++) months.push(addMonths(from, index - monthIndex(from)));
  return months;
};

export const round = (value: number, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const finite = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/** Growth from one value to the next, in percent; null when either is missing or the first is not positive. */
export const growth = (previous: number | null | undefined, current: number | null | undefined) =>
  finite(previous) && finite(current) && previous > 0 ? ((current - previous) / previous) * 100 : null;

/** Compound growth per period over `periods` periods, in percent (the workbook's RRI). */
export const cagr = (first: number | null | undefined, last: number | null | undefined, periods: number) =>
  finite(first) && finite(last) && first > 0 && last > 0 && periods > 0 ? ((last / first) ** (1 / periods) - 1) * 100 : null;

/**
 * Change relative to the mean of the two values, in percent: symmetric, so 100 → 50 and 50 → 100 read as the same
 * size of change (the workbook's job turnover, P458). Null when both are 0.
 */
export const symmetricChange = (previous: number | null | undefined, current: number | null | undefined) => {
  if (!finite(previous) || !finite(current)) return null;
  const mean = (Math.abs(previous) + Math.abs(current)) / 2;
  return mean > 0 ? (Math.abs(current - previous) / mean) * 100 : null;
};

/** The measured points of a series, oldest first. */
export const measured = (series: Point[]) =>
  series.filter((point): point is { period: string; value: number } => finite(point.value)).sort((a, b) => monthIndex(a.period) - monthIndex(b.period));

/** Ordinary least squares on one variable: y = intercept + slope·x. Null with fewer than two distinct x. */
export const linearTrend = (points: Array<{ x: number; y: number }>) => {
  if (points.length < 2) return null;
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  const sxx = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  if (sxx === 0) return null;
  const slope = points.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0) / sxx;
  return { slope, intercept: meanY - slope * meanX };
};

export type ForecastMethod = 'trend' | 'growth';
export const FORECAST_METHODS: ForecastMethod[] = ['trend', 'growth'];

/** A forecast needs this many measured months: two points always fit a line exactly and say nothing. */
export const MIN_FORECAST_POINTS = 3;

/** The most recent months a forecast is fitted on: older ones describe an organisation that has since changed. */
export const FORECAST_WINDOW = 12;

/**
 * The forecast from the month after the last measured one up to `until`, or null when there is too little to go on.
 *
 *   - trend: a straight line through the last FORECAST_WINDOW measured months, moved so it passes through the
 *     last actual (the level shift);
 *   - growth: the compound monthly growth between the first and the last of those months, applied to the last
 *     actual. Right for things that grow by a share (output, revenue); wrong for a percentage near its ceiling.
 *
 * `monthlyGrowth`, when given, replaces the growth worked out from the data: a what-if (simulateForecast).
 */
export const forecast = (
  series: Point[],
  until: string,
  method: ForecastMethod = 'trend',
  monthlyGrowth?: number | null,
): Point[] | null => {
  const points = measured(series).slice(-FORECAST_WINDOW);
  if (!points.length) return null;
  const last = points[points.length - 1];
  const months = monthRange(addMonths(last.period, 1), until);
  if (!months.length) return [];

  if (finite(monthlyGrowth)) {
    return months.map((period, step) => ({ period, value: last.value * (1 + monthlyGrowth / 100) ** (step + 1) }));
  }
  if (points.length < MIN_FORECAST_POINTS) return null;

  if (method === 'growth') {
    const rate = cagr(points[0].value, last.value, monthIndex(last.period) - monthIndex(points[0].period));
    if (rate === null) return null;
    return months.map((period, step) => ({ period, value: last.value * (1 + rate / 100) ** (step + 1) }));
  }

  const line = linearTrend(points.map((point) => ({ x: monthIndex(point.period), y: point.value })));
  if (!line) return null;
  // The level shift: the line's own value at the last actual month is replaced by the actual.
  const shift = last.value - (line.intercept + line.slope * monthIndex(last.period));
  return months.map((period) => ({ period, value: line.intercept + line.slope * monthIndex(period) + shift }));
};

/**
 * Where an indicator should be in `period` on the straight path from its baseline to its target, or null outside
 * that span. A target with no path is just a number at the end; with one, being behind shows months before.
 */
export const trajectory = (
  baseline: { period: string; value: number } | null,
  target: { period: string; value: number } | null,
  period: string,
) => {
  if (!baseline || !target) return null;
  const span = monthIndex(target.period) - monthIndex(baseline.period);
  const step = monthIndex(period) - monthIndex(baseline.period);
  if (span <= 0 || step < 0 || step > span) return null;
  return baseline.value + ((target.value - baseline.value) * step) / span;
};

/** How far an indicator is from its baseline, as an index: baseline = 100, better is above 100 either way. */
export const indexAgainstBaseline = (value: number | null | undefined, baseline: number | null | undefined, higherIsBetter: boolean) => {
  if (!finite(value) || !finite(baseline) || baseline <= 0) return null;
  if (higherIsBetter) return (value / baseline) * 100;
  return value > 0 ? (baseline / value) * 100 : null;
};

/** An index is capped so one indicator that tripled cannot carry the whole composite. */
export const INDEX_CAP = 200;

/**
 * The weighted mean of several indicators' indices (indexAgainstBaseline) in one period, and the share of the
 * weight that had a value. Null when nothing had one. Weights need not add up to anything.
 */
export const compositeIndex = (parts: Array<{ index: number | null; weight: number }>) => {
  const totalWeight = parts.reduce((sum, part) => sum + Math.max(part.weight, 0), 0);
  const present = parts.filter((part) => finite(part.index) && part.weight > 0);
  const weight = present.reduce((sum, part) => sum + part.weight, 0);
  if (!weight || !totalWeight) return null;
  const value = present.reduce((sum, part) => sum + Math.min(part.index as number, INDEX_CAP) * part.weight, 0) / weight;
  return { value, coverage: weight / totalWeight };
};

/** Each value against the best one, which is 100; null for a missing value, or when nothing is positive. */
export const gapIndex = <K extends string>(rows: Array<{ key: K; value: number | null }>, higherIsBetter = true) => {
  const values = rows.map((row) => row.value).filter((value): value is number => finite(value) && value > 0);
  if (!values.length) return rows.map((row) => ({ key: row.key, index: null as number | null }));
  const best = higherIsBetter ? Math.max(...values) : Math.min(...values);
  return rows.map((row) => ({
    key: row.key,
    index: finite(row.value) && row.value > 0 ? (higherIsBetter ? row.value / best : best / row.value) * 100 : null,
  }));
};

// ---------------------------------------------------------------------------------------------------------------
// Least squares with p-values (the workbook's LINEST + T.DIST.2T).
// ---------------------------------------------------------------------------------------------------------------

/** ln Γ(x), Lanczos. */
const logGamma = (x: number): number => {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let series = 1.000000000190015;
  for (const coefficient of c) series += coefficient / ++y;
  return -tmp + Math.log((2.5066282746310005 * series) / x);
};

/** The continued fraction of the incomplete beta function (Numerical Recipes betacf). */
const betaFraction = (a: number, b: number, x: number) => {
  const tiny = 1e-30;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  d = 1 / (Math.abs(d) < tiny ? tiny : d);
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a - 1 + m2) * (a + m2));
    d = 1 / (Math.abs(1 + aa * d) < tiny ? tiny : 1 + aa * d);
    c = Math.abs(1 + aa / c) < tiny ? tiny : 1 + aa / c;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + 1 + m2));
    d = 1 / (Math.abs(1 + aa * d) < tiny ? tiny : 1 + aa * d);
    c = Math.abs(1 + aa / c) < tiny ? tiny : 1 + aa / c;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 3e-14) break;
  }
  return h;
};

/** The regularised incomplete beta function I_x(a, b). */
export const incompleteBeta = (x: number, a: number, b: number) => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (front * betaFraction(a, b, x)) / a : 1 - (front * betaFraction(b, a, 1 - x)) / b;
};

/** Two-tailed p-value of a t statistic with `df` degrees of freedom (Excel T.DIST.2T). */
export const twoTailedP = (t: number, df: number) => (df > 0 && Number.isFinite(t) ? incompleteBeta(df / (df + t * t), df / 2, 0.5) : null);

/** Inverts a small square matrix (Gauss-Jordan with partial pivoting); null when it is singular. */
const invert = (matrix: number[][]): number[][] | null => {
  const n = matrix.length;
  const a = matrix.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  for (let column = 0; column < n; column++) {
    let pivot = column;
    for (let row = column + 1; row < n; row++) if (Math.abs(a[row][column]) > Math.abs(a[pivot][column])) pivot = row;
    if (Math.abs(a[pivot][column]) < 1e-12) return null;
    [a[column], a[pivot]] = [a[pivot], a[column]];
    const divisor = a[column][column];
    for (let j = 0; j < 2 * n; j++) a[column][j] /= divisor;
    for (let row = 0; row < n; row++) {
      if (row === column) continue;
      const factor = a[row][column];
      for (let j = 0; j < 2 * n; j++) a[row][j] -= factor * a[column][j];
    }
  }
  return a.map((row) => row.slice(n));
};

export interface Coefficient {
  /** 'intercept' or the variable's name. */
  name: string;
  estimate: number;
  standardError: number;
  t: number;
  p: number | null;
}

export interface Regression {
  n: number;
  degreesOfFreedom: number;
  rSquared: number;
  adjustedRSquared: number;
  coefficients: Coefficient[];
}

/**
 * y = b0 + b1·x1 + … by ordinary least squares, with each coefficient's standard error, t and two-tailed p.
 * `xs[k]` is variable k's values, aligned with `y`. Null when there are not more observations than coefficients
 * plus one, or when the variables are collinear.
 */
export const leastSquares = (y: number[], xs: Array<{ name: string; values: number[] }>): Regression | null => {
  const n = y.length;
  const k = xs.length + 1;
  if (n < k + 2 || xs.some((x) => x.values.length !== n)) return null;
  const rows = y.map((_, i) => [1, ...xs.map((x) => x.values[i])]);
  const xtx = Array.from({ length: k }, (_, a) => Array.from({ length: k }, (_, b) => rows.reduce((sum, row) => sum + row[a] * row[b], 0)));
  const inverse = invert(xtx);
  if (!inverse) return null;
  const xty = Array.from({ length: k }, (_, a) => rows.reduce((sum, row, i) => sum + row[a] * y[i], 0));
  const beta = inverse.map((row) => row.reduce((sum, value, j) => sum + value * xty[j], 0));

  const fitted = rows.map((row) => row.reduce((sum, value, j) => sum + value * beta[j], 0));
  const meanY = y.reduce((sum, value) => sum + value, 0) / n;
  const residual = y.reduce((sum, value, i) => sum + (value - fitted[i]) ** 2, 0);
  const total = y.reduce((sum, value) => sum + (value - meanY) ** 2, 0);
  const df = n - k;
  const variance = residual / df;
  const rSquared = total > 0 ? 1 - residual / total : 0;

  return {
    n,
    degreesOfFreedom: df,
    rSquared,
    adjustedRSquared: 1 - ((1 - rSquared) * (n - 1)) / df,
    coefficients: beta.map((estimate, j) => {
      const standardError = Math.sqrt(Math.max(variance * inverse[j][j], 0));
      const t = standardError > 0 ? estimate / standardError : Number.POSITIVE_INFINITY;
      return {
        name: j === 0 ? 'intercept' : xs[j - 1].name,
        estimate,
        standardError,
        t,
        p: standardError > 0 ? twoTailedP(t, df) : 0,
      };
    }),
  };
};
