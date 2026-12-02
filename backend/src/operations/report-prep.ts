/**
 * K5, time spent preparing the monthly report (thesis table `kpi`). The other measures are counted from the records;
 * this one cannot be, because the work happens outside the system (gathering figures, writing them up). So whoever
 * prepares a month's report writes down how long it took, and says how it was made:
 *
 *   manual   the way it was done before the system: spreadsheets, copying, asking around (the baseline)
 *   system   with the system's monthly report
 *
 * The result is the mean of each, and how much shorter the system's is. Pure rules here; storage in
 * ReportPrepService. Nobody's single time is ranked: the page shows only the means and the count behind them.
 */

export const PREP_METHODS = ['manual', 'system'] as const;
export type PrepMethod = (typeof PREP_METHODS)[number];

/** Five working days: anything longer is a typo, not a month's report. */
export const MAX_PREP_MINUTES = 5 * 8 * 60;
export const MAX_PREP_NOTE = 200;

export interface PrepInput {
  period?: unknown;
  method?: unknown;
  minutes?: unknown;
  note?: unknown;
}

/** Why a recorded time cannot be kept, as the name of the field at fault, or null when it is fine. */
export const prepRefusal = (input: PrepInput): 'period' | 'method' | 'minutes' | 'note' | null => {
  if (typeof input.period !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period)) return 'period';
  if (!PREP_METHODS.includes(input.method as PrepMethod)) return 'method';
  if (typeof input.minutes !== 'number' || !Number.isInteger(input.minutes) || input.minutes < 1 || input.minutes > MAX_PREP_MINUTES) {
    return 'minutes';
  }
  if (input.note !== undefined && (typeof input.note !== 'string' || input.note.length > MAX_PREP_NOTE)) return 'note';
  return null;
};

export interface PrepRow {
  period: string;
  method: string;
  minutes: number;
}

export interface MethodFigure {
  /** How many reports were timed this way. */
  count: number;
  /** Mean minutes, one decimal; null with nothing timed. */
  mean: number | null;
  median: number | null;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

const figure = (minutes: number[]): MethodFigure => {
  if (!minutes.length) return { count: 0, mean: null, median: null };
  const sorted = [...minutes].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return { count: sorted.length, mean: round1(sorted.reduce((sum, value) => sum + value, 0) / sorted.length), median: round1(median) };
};

/**
 * Both methods' figures and the reduction: (manual mean − system mean) / manual mean, in percent with one decimal.
 * The reduction is null until both have at least one time: a number against nothing is not a result.
 */
export const summarizePrep = (rows: PrepRow[]) => {
  const manual = figure(rows.filter((row) => row.method === 'manual').map((row) => row.minutes));
  const system = figure(rows.filter((row) => row.method === 'system').map((row) => row.minutes));
  const reduction =
    manual.mean && system.mean !== null ? round1(((manual.mean - system.mean) / manual.mean) * 100) : null;
  return { manual, system, reduction };
};
