/**
 * Chart palette.
 *
 * The blues and greys are the design system's (tailwind.config.js), measured
 * against the two surfaces charts render on: the card, white in light mode and
 * gray-800 in dark. palette.test.ts holds what they must keep.
 *
 *   single hue      blue-600 light / blue-400 dark, 3:1 or better on its card
 *   ordinal ramp    5 steps, monotone lightness, and the step nearest the
 *                   surface clears the 2:1 floor in both modes
 */

export const chartSurface = {
  light: '#ffffff',
  dark: '#1c2637',
} as const;

/** One measure, one colour. Bars that only compare magnitude use this. */
export const seriesHue = {
  light: '#2450cc',
  dark: '#7397f4',
} as const;

/**
 * For categories that carry a real order — pipeline stages, tiers. Never use
 * this for nominal categories: it would encode bar length twice.
 */
export const ordinalRamp = {
  light: ['#90aef7', '#7397f4', '#4068e4', '#2450cc', '#1a3585'],
  dark: ['#dce6fd', '#bccffb', '#90aef7', '#7397f4', '#4068e4'],
} as const;

/**
 * Condition bands for a 5S audit score, used to colour zones on the area map.
 *
 * A score is not a magnitude to be ramped — practitioners read it in bands, so
 * this is a status scale, not a sequential one. Validated as a categorical set
 * against the map surface, which is white in both themes:
 *
 *   CVD separation   worst adjacent pair ΔE 19.9 (protan), 30.4 (tritan)
 *   normal vision    worst adjacent pair ΔE 29.1
 *
 * Never the only signal: the zone prints its score as text beside the colour,
 * and `auditBandLabel` names the band for anyone who cannot use either.
 */
export const auditBands = {
  /** At or above the 5S pass mark. */
  good: '#0d7f56',
  /** Below the pass mark — corrective work is already raised. */
  watch: '#e0a800',
  /** Well below. Needs attention this week, not next. */
  poor: '#9e1f1a',
  /** Never audited. Absence of data, not a bad result — so no band colour. */
  none: '#8a8d91',
} as const;

/**
 * The bands as text. The fills above were chosen to tell apart on the map, not
 * to be read as type: `watch` is 2:1 on a white card and every band is under
 * 3:1 on a dark one. A score or a due date written in its band's colour takes
 * these instead - 4.5:1 or better on white and on gray-800.
 */
export const auditBandText: Record<AuditBand, string> = {
  good: 'text-[#0d7f56] dark:text-green-400',
  watch: 'text-amber-700 dark:text-amber-400',
  poor: 'text-[#9e1f1a] dark:text-red-400',
  none: 'text-gray-500 dark:text-gray-400',
};

export const AUDIT_PASSING_SCORE = 85;
export const AUDIT_URGENT_SCORE = 70;

export type AuditBand = keyof typeof auditBands;

export const auditBandFor = (score?: number): AuditBand => {
  if (score === undefined || score === null || Number.isNaN(score)) return 'none';
  if (score >= AUDIT_PASSING_SCORE) return 'good';
  if (score >= AUDIT_URGENT_SCORE) return 'watch';
  return 'poor';
};

/** Chrome and ink. Labels never wear a series colour. */
export const chartInk = {
  light: {
    grid: '#dde2ea',
    axis: '#c3cbd7',
    muted: '#5c697d',
    /** Direct value labels carry data, so they sit a step above axis ticks. */
    secondary: '#465266',
    primary: '#111a2b',
    tooltipBg: '#ffffff',
    tooltipBorder: '#dde2ea',
  },
  dark: {
    grid: '#344054',
    axis: '#465266',
    muted: '#96a2b4',
    secondary: '#c3cbd7',
    primary: '#f5f7fa',
    tooltipBg: '#111a2b',
    tooltipBorder: '#344054',
  },
} as const;

export type ChartMode = 'light' | 'dark';

export const chartTheme = (isDark: boolean) => {
  const mode: ChartMode = isDark ? 'dark' : 'light';

  return {
    mode,
    surface: chartSurface[mode],
    series: seriesHue[mode],
    ordinal: ordinalRamp[mode],
    ink: chartInk[mode],
  };
};
