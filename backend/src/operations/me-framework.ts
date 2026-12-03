/**
 * The organisation's monitoring and evaluation (M&E) framework: pillars, the indicators under them, each with a
 * baseline, a target and the straight path between, and what the measured series says about getting there. Rules
 * only; storage in entities/me.entity.ts, flow in me.service.ts, the arithmetic in indicator-math.ts.
 *
 * The shape is the national productivity model's (Mongolian Productivity Organization, EU-ERA 2026): five pillars
 * of indicators, each followed from a baseline year along a trajectory, forecast, and tried under a what-if beside
 * the baseline. Here it is an organisation's: pillars a management team names (delivery, quality, people…),
 * indicators typed in each month or counted from the records the platform already keeps (the monthly report's
 * K1–K6, completion, hours, output per hour), and months instead of years.
 */
import {
  addMonths,
  compositeIndex,
  FORECAST_METHODS,
  ForecastMethod,
  forecast,
  growth,
  indexAgainstBaseline,
  isMonth,
  leastSquares,
  measured,
  monthIndex,
  monthRange,
  Point,
  round,
  trajectory,
} from './indicator-math';

/**
 * Where an indicator's values come from. `manual` is typed each month; the rest are read from the monthly report
 * (operations/monthly-report.ts) or the productivity accounts (productivity-accounts.ts), so nobody types what the
 * platform already counts.
 */
export const INDICATOR_SOURCES = [
  'manual',
  'on_time_rate', // K1 % of completed work finished by its due date
  'late_days', // K2 mean days late of overdue work
  'audit_score', // K3 mean 5S audit score
  'fix_days', // K4 mean days to close a fix
  'checkin_rate', // K6 % of weekly check-ins written
  'work_linkage', // % of work logs linked to a task or project
  'completion_rate', // % of the month's planned tasks completed
  'hours', // hours recorded
  'output_per_hour', // the productivity accounts: output ÷ hours (₮ per hour)
] as const;
export type IndicatorSource = (typeof INDICATOR_SOURCES)[number];

/** Sources where less is better, so a new indicator gets the right direction without asking. */
const LOWER_IS_BETTER: IndicatorSource[] = ['late_days', 'fix_days'];

export type Direction = 'higher' | 'lower';

/** At most this many pillars and indicators: a framework nobody can read on one screen is not followed. */
export const MAX_PILLARS = 8;
export const MAX_INDICATORS = 60;

/** How far a series is read back: two years of months. */
export const MAX_SERIES_MONTHS = 24;

/** A relationship is not reported from fewer months: with less, a p-value gives confidence nobody has earned. */
export const MIN_OBSERVATIONS = 12;

export interface IndicatorDefinition {
  id: string;
  name: string;
  pillarId?: string | null;
  unit: string;
  direction: Direction;
  source: IndicatorSource;
  departmentId?: string | null;
  baselinePeriod?: string | null;
  baselineValue?: number | null;
  targetPeriod?: string | null;
  targetValue?: number | null;
  weight: number;
  forecastMethod: ForecastMethod;
}

type Invalid = { invalid: string };

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const number = (value: unknown) =>
  value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);

/** A pillar as stored, or the field that is wrong. */
export const cleanPillar = (input: Record<string, unknown> | null | undefined): { name: string; description: string; position: number } | Invalid => {
  const raw = input ?? {};
  const name = text(raw.name, 80);
  if (name.length < 2) return { invalid: 'name' };
  const position = Math.round(Number(raw.position ?? 0));
  return { name, description: text(raw.description, 400), position: Number.isFinite(position) ? Math.max(0, Math.min(position, 99)) : 0 };
};

/**
 * An indicator as stored, or the field that is wrong. A target needs its month and a baseline needs its month;
 * the target must come after the baseline, since a path runs forward.
 */
export const cleanIndicator = (input: Record<string, unknown> | null | undefined): Omit<IndicatorDefinition, 'id'> | Invalid => {
  const raw = input ?? {};
  const name = text(raw.name, 160);
  if (name.length < 2) return { invalid: 'name' };
  const source = INDICATOR_SOURCES.includes(raw.source as IndicatorSource) ? (raw.source as IndicatorSource) : null;
  if (!source) return { invalid: 'source' };
  const direction: Direction =
    raw.direction === 'higher' || raw.direction === 'lower' ? raw.direction : LOWER_IS_BETTER.includes(source) ? 'lower' : 'higher';

  const baselinePeriod = raw.baselinePeriod ? String(raw.baselinePeriod) : null;
  if (baselinePeriod !== null && !isMonth(baselinePeriod)) return { invalid: 'baselinePeriod' };
  const targetPeriod = raw.targetPeriod ? String(raw.targetPeriod) : null;
  if (targetPeriod !== null && !isMonth(targetPeriod)) return { invalid: 'targetPeriod' };
  const targetValue = number(raw.targetValue);
  if ((targetPeriod === null) !== (targetValue === null)) return { invalid: 'target' };
  if (baselinePeriod && targetPeriod && monthIndex(targetPeriod) <= monthIndex(baselinePeriod)) return { invalid: 'targetPeriod' };

  const weight = Math.round(Number(raw.weight ?? 1));
  if (!(weight >= 0 && weight <= 100)) return { invalid: 'weight' };
  const forecastMethod = FORECAST_METHODS.includes(raw.forecastMethod as ForecastMethod) ? (raw.forecastMethod as ForecastMethod) : 'trend';
  // Only typed and output-per-hour indicators can be a department's; the report's measures are the organisation's.
  const departmentId = (source === 'manual' || source === 'output_per_hour') && typeof raw.departmentId === 'string' && raw.departmentId ? raw.departmentId : null;

  return {
    name,
    pillarId: typeof raw.pillarId === 'string' && raw.pillarId ? raw.pillarId : null,
    unit: text(raw.unit, 20),
    direction,
    source,
    departmentId,
    baselinePeriod,
    baselineValue: number(raw.baselineValue),
    targetPeriod,
    targetValue,
    weight,
    forecastMethod,
  };
};

/** One typed value, or null when it is not a number. Values are not range-checked: an indicator can be anything. */
export const cleanValue = (input: unknown) => {
  const value = number(input);
  return value === null || Math.abs(value) > 1e12 ? null : value;
};

/**
 * What a status means, for the person reading it:
 *   achieved   - the target is already met;
 *   on_track   - on or ahead of the path, and the forecast reaches the target;
 *   at_risk    - behind the path today, though the forecast still reaches the target;
 *   off_track  - the forecast does not reach the target by its month;
 *   no_target  - measured, with nothing to measure against;
 *   no_data    - nothing measured yet.
 */
export type IndicatorStatus = 'achieved' | 'on_track' | 'at_risk' | 'off_track' | 'no_target' | 'no_data';

/** How far the forecast reaches when there is no target month: half a year. */
export const DEFAULT_HORIZON = 6;

export interface IndicatorReading {
  latest: Point | null;
  /** Growth from the measured month before, in percent. */
  change: number | null;
  baseline: number | null;
  /** Where the path says it should be in the latest month. */
  expected: number | null;
  /** Index against the baseline in the latest month (baseline = 100). */
  index: number | null;
  forecast: Point[];
  /** The forecast (or the actual, once that month is past) in the target month. */
  atTarget: number | null;
  status: IndicatorStatus;
}

const better = (direction: Direction, value: number, than: number) => (direction === 'higher' ? value >= than : value <= than);

/** The baseline's value: as typed, or the series' own value in the baseline month. */
export const baselineOf = (indicator: Pick<IndicatorDefinition, 'baselinePeriod' | 'baselineValue'>, series: Point[]) => {
  if (typeof indicator.baselineValue === 'number') return indicator.baselineValue;
  if (!indicator.baselinePeriod) return null;
  return series.find((point) => point.period === indicator.baselinePeriod)?.value ?? null;
};

/** Everything the framework shows about one indicator, from its definition and its measured months. */
export const readIndicator = (indicator: IndicatorDefinition, series: Point[], monthlyGrowth?: number | null): IndicatorReading => {
  const points = measured(series);
  const latest = points[points.length - 1] ?? null;
  const previous = points[points.length - 2] ?? null;
  const baseline = baselineOf(indicator, series);
  const target =
    indicator.targetPeriod && typeof indicator.targetValue === 'number' ? { period: indicator.targetPeriod, value: indicator.targetValue } : null;
  const start = indicator.baselinePeriod && baseline !== null ? { period: indicator.baselinePeriod, value: baseline } : null;

  if (!latest) {
    return { latest: null, change: null, baseline, expected: null, index: null, forecast: [], atTarget: null, status: 'no_data' };
  }

  const until = target && monthIndex(target.period) > monthIndex(latest.period) ? target.period : addMonths(latest.period, DEFAULT_HORIZON);
  const ahead = forecast(series, until, indicator.forecastMethod, monthlyGrowth) ?? [];
  const expected = trajectory(start, target, latest.period);

  let atTarget: number | null = null;
  if (target) {
    atTarget =
      monthIndex(target.period) <= monthIndex(latest.period)
        ? series.find((point) => point.period === target.period)?.value ?? latest.value
        : ahead.find((point) => point.period === target.period)?.value ?? null;
  }

  let status: IndicatorStatus;
  if (!target) status = 'no_target';
  else if (better(indicator.direction, latest.value, target.value)) status = 'achieved';
  else if (atTarget !== null && !better(indicator.direction, atTarget, target.value)) status = 'off_track';
  else if (expected !== null && !better(indicator.direction, latest.value, expected)) status = 'at_risk';
  else status = atTarget === null && expected === null ? 'no_target' : 'on_track';

  return {
    latest,
    change: previous ? growth(previous.value, latest.value) : null,
    baseline,
    expected,
    index: indexAgainstBaseline(latest.value, baseline, indicator.direction === 'higher'),
    forecast: ahead.map((point) => ({ period: point.period, value: point.value === null ? null : round(point.value, 2) })),
    atTarget: atTarget === null ? null : round(atTarget, 2),
    status,
  };
};

/**
 * A what-if on one indicator (the model's Simulation sheet and Diff): the forecast if it grew by `monthlyGrowth`
 * percent a month from now on, beside the forecast from its own data, month by month, and the difference.
 */
export const simulateIndicator = (indicator: IndicatorDefinition, series: Point[], monthlyGrowth: number) => {
  const baseline = readIndicator(indicator, series);
  const simulated = readIndicator(indicator, series, monthlyGrowth);
  const months = [...new Set([...baseline.forecast, ...simulated.forecast].map((point) => point.period))].sort();
  const at = (points: Point[], period: string) => points.find((point) => point.period === period)?.value ?? null;
  return {
    baseline: { forecast: baseline.forecast, atTarget: baseline.atTarget, status: baseline.status },
    simulated: { forecast: simulated.forecast, atTarget: simulated.atTarget, status: simulated.status },
    difference: months.map((period) => {
      const a = at(baseline.forecast, period);
      const b = at(simulated.forecast, period);
      return { period, value: a === null || b === null ? null : round(b - a, 2) };
    }),
  };
};

/**
 * The composite index of a set of indicators month by month (baseline = 100), weighted by each one's weight;
 * `coverage` is the share of the weight measured that month, so a month standing on one indicator is seen as one.
 */
export const compositeSeries = (items: Array<{ indicator: IndicatorDefinition; series: Point[] }>, months: string[]) =>
  months.map((period) => {
    const parts = items.map(({ indicator, series }) => ({
      weight: indicator.weight,
      index: indexAgainstBaseline(
        series.find((point) => point.period === period)?.value ?? null,
        baselineOf(indicator, series),
        indicator.direction === 'higher',
      ),
    }));
    const composite = compositeIndex(parts);
    return { period, value: composite ? round(composite.value) : null, coverage: composite ? round(composite.coverage, 2) : 0 };
  });

/**
 * Whether one indicator moves with others over the months all of them were measured (the model's regressions,
 * on an organisation's months): least squares with p-values. Refused below MIN_OBSERVATIONS, with how many there were.
 */
export const relationship = (y: { name: string; series: Point[] }, xs: Array<{ name: string; series: Point[] }>) => {
  const valueIn = (series: Point[], period: string) => series.find((point) => point.period === period)?.value ?? null;
  const months = measured(y.series)
    .map((point) => point.period)
    .filter((period) => xs.every((x) => valueIn(x.series, period) !== null));
  if (months.length < MIN_OBSERVATIONS) return { observations: months.length, regression: null };
  const regression = leastSquares(
    months.map((period) => valueIn(y.series, period) as number),
    xs.map((x) => ({ name: x.name, values: months.map((period) => valueIn(x.series, period) as number) })),
  );
  return { observations: months.length, regression };
};

/** The months a framework is read over: up to MAX_SERIES_MONTHS ending at `to`, never before `from`. */
export const seriesMonths = (to: string, from?: string | null) => {
  const earliest = addMonths(to, -(MAX_SERIES_MONTHS - 1));
  const start = from && isMonth(from) && monthIndex(from) > monthIndex(earliest) ? from : earliest;
  return monthRange(start, to);
};
