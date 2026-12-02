/**
 * What the monitoring page shows, worked out from what the server sent (backend operations/me-framework.ts):
 * the rows an indicator's chart draws, how a value is written, and how a status is coloured. Pure, so it is tested
 * without a browser.
 */
import type { CompositePoint, Indicator, IndicatorStatus, Point, Simulation } from '../../services/monitoring.service';

const monthIndex = (period: string) => Number(period.slice(0, 4)) * 12 + Number(period.slice(5, 7)) - 1;

/** One month of an indicator's chart: measured, forecast, the path to the target, and a what-if when one is tried. */
export interface ChartRow {
  period: string;
  actual: number | null;
  forecast: number | null;
  path: number | null;
  simulated: number | null;
}

/** Where the baseline-to-target path is in `period`; null outside it (the server's trajectory, for drawing). */
export const pathValue = (indicator: Indicator, period: string) => {
  const baseline = indicator.reading.baseline;
  if (!indicator.baselinePeriod || baseline === null || !indicator.targetPeriod || indicator.targetValue == null) return null;
  const span = monthIndex(indicator.targetPeriod) - monthIndex(indicator.baselinePeriod);
  const step = monthIndex(period) - monthIndex(indicator.baselinePeriod);
  if (span <= 0 || step < 0 || step > span) return null;
  return baseline + ((indicator.targetValue - baseline) * step) / span;
};

/**
 * The chart's rows: the measured months from the first one measured, then the forecast months. The forecast line
 * starts at the last actual so the two read as one line, solid then dashed (the model's dashboard: history, then
 * forecast). Months before anything was measured are left off: a long empty start says nothing.
 */
export const chartRows = (indicator: Indicator, simulation?: Simulation | null): ChartRow[] => {
  const first = indicator.series.findIndex((point) => point.value !== null);
  const measured = first < 0 ? [] : indicator.series.slice(first);
  const latest = indicator.reading.latest;
  const ahead = indicator.reading.forecast;
  const simulatedAt = (period: string) => simulation?.simulated.forecast.find((point) => point.period === period)?.value ?? null;

  const rows: ChartRow[] = measured.map((point) => ({
    period: point.period,
    actual: point.value,
    forecast: latest && point.period === latest.period ? latest.value : null,
    path: pathValue(indicator, point.period),
    simulated: simulation && latest && point.period === latest.period ? latest.value : null,
  }));
  for (const point of ahead) {
    rows.push({ period: point.period, actual: null, forecast: point.value, path: pathValue(indicator, point.period), simulated: simulatedAt(point.period) });
  }
  return rows;
};

/** A number as people read it: thousands separated, at most one decimal (two under 10), and the unit. */
export const formatValue = (value: number | null | undefined, unit = '') => {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  const digits = Math.abs(value) < 10 ? 2 : Math.abs(value) < 1000 ? 1 : 0;
  const text = value.toLocaleString('en-US', { maximumFractionDigits: digits });
  return unit ? `${text} ${unit}` : text;
};

/** Growth with its sign: +3.2%, -1.0%; a dash when nothing to compare. */
export const formatChange = (value: number | null | undefined) =>
  value === null || value === undefined || !Number.isFinite(value) ? '-' : `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;

/** Tailwind classes for a status badge: green done or on track, amber at risk, red off track, grey otherwise. */
export const statusTone = (status: IndicatorStatus) => {
  switch (status) {
    case 'achieved':
    case 'on_track':
      return 'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300';
    case 'at_risk':
      return 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300';
    case 'off_track':
      return 'bg-red-100 text-red-800 dark:bg-red-900/40 dark:text-red-300';
    default:
      return 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300';
  }
};

/** How many indicators stand at each status, for the summary line at the top. */
export const statusCounts = (indicators: Indicator[]) =>
  indicators.reduce<Record<IndicatorStatus, number>>(
    (counts, indicator) => ({ ...counts, [indicator.reading.status]: counts[indicator.reading.status] + 1 }),
    { achieved: 0, on_track: 0, at_risk: 0, off_track: 0, no_target: 0, no_data: 0 },
  );

/** The latest month of a composite index that has a value. */
export const latestComposite = (points: CompositePoint[]) => [...points].reverse().find((point) => point.value !== null) ?? null;

/** The value typed for `period`, for prefilling the month's input. */
export const valueIn = (series: Point[], period: string) => series.find((point) => point.period === period)?.value ?? null;
