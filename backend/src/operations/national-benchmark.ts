/**
 * Mongolia's labour productivity by sector, 2024 (actual) to 2035 (forecast): gross value added per person
 * employed, million ₮ a year. Lets an organisation set its own output per person beside its sector's (STATUS M&E 6).
 *
 * Source: "Monitoring and Evaluation Model for Mongolia Productivity" (Mongolian Productivity Organization,
 * National Productivity Master Plan; EU-ERA Centre for Future Labor Market Studies, January 2026), sheet Output,
 * rows "LP <sector>", baseline scenario. 2024 is the last year of NSO data; later years are the model's forecast
 * and carry its caveats (estimates on 7–15 years of data). Sector codes are ISIC Rev.4 sections.
 *
 * Kept as data in the code rather than a table: it changes when the model is re-run, which is a release, and an
 * organisation has nothing of its own to add to it.
 */

export const BENCHMARK_SOURCE = 'MnE model for Mongolia productivity (MPO / EU-ERA, Jan 2026), Output sheet, baseline';
export const BENCHMARK_FIRST_YEAR = 2024;
/** The last year of national statistics; later years are forecast. */
export const BENCHMARK_LAST_ACTUAL = 2024;

export interface SectorProductivity {
  /** ISIC Rev.4 section, or 'total' for the whole economy. */
  code: string;
  name: string;
  /** Million ₮ per person employed, 2024 … 2035. */
  values: number[];
}

export const SECTOR_PRODUCTIVITY: SectorProductivity[] = [
  { code: 'A', name: 'Agriculture', values: [7.73, 9.88, 10.02, 10.17, 10.35, 10.56, 10.78, 10.97, 11.13, 11.31, 11.5, 11.69] },
  { code: 'B', name: 'Mining and quarrying', values: [113.98, 110.68, 109.74, 108.92, 107.47, 106.03, 104.64, 103.64, 102.8, 101.86, 100.45, 99.33] },
  { code: 'C', name: 'Manufacturing', values: [16.57, 17.98, 18.7, 19.28, 19.96, 20.3, 20.56, 20.86, 21.2, 22.12, 22.93, 23.59] },
  { code: 'D', name: 'Electricity, gas, steam, air conditioning supply', values: [20.56, 24.66, 24.49, 24.7, 23.42, 21.8, 21.07, 20.76, 20.72, 20.31, 19.6, 19.1] },
  { code: 'E', name: 'Water supply; sewerage, waste management and remediation activities', values: [21.88, 23.51, 22.99, 22.54, 23.52, 24.52, 25.12, 24.52, 24.79, 25.8, 26.95, 27.76] },
  { code: 'F', name: 'Construction', values: [11.6, 11.46, 11.85, 12.21, 12.58, 12.92, 13.15, 13.59, 13.8, 13.88, 14.07, 14.33] },
  { code: 'G', name: 'Wholesale and retail trade; repair of motor vehicles and motorcycles', values: [18.07, 18.06, 18.31, 18.65, 18.99, 19.4, 19.85, 20.22, 20.51, 20.83, 21.33, 21.76] },
  { code: 'H', name: 'Transportation and storage', values: [21.97, 22.27, 22.9, 23.71, 24.13, 24.96, 26.16, 26.91, 27.51, 28.13, 28.95, 29.84] },
  { code: 'I', name: 'Accommodation and food service activities', values: [8.73, 8.82, 9.12, 9.42, 9.69, 9.94, 10.23, 10.53, 10.87, 11.24, 11.61, 11.99] },
  { code: 'J', name: 'Information and communication', values: [31.18, 32.26, 32.47, 32.86, 33.31, 34.09, 34.77, 34.7, 35.25, 36.21, 37.37, 38.31] },
  { code: 'K', name: 'Financial and insurance activities', values: [55.78, 54.82, 56.51, 57.68, 58.05, 58.99, 59.4, 59.64, 60.57, 61.93, 63.78, 65.14] },
  { code: 'L', name: 'Real estate activities', values: [291.39, 288.36, 290.74, 292.55, 294.46, 295.55, 296.07, 297.81, 298.66, 299.08, 298.88, 299.08] },
  { code: 'M', name: 'Professional, scientific and technical activities', values: [24.41, 24.48, 24.27, 24.81, 25.39, 26.08, 26.83, 27.27, 28.09, 29.04, 29.52, 30.24] },
  { code: 'N', name: 'Administrative and support service activities', values: [14.5, 13.93, 15.06, 16.11, 17.22, 17.44, 18.75, 19.77, 20.59, 20.9, 21.62, 22.54] },
  { code: 'O', name: 'Public administration and defence; compulsory social insurance', values: [16.65, 16.93, 17.27, 17.62, 17.98, 18.37, 18.77, 19.15, 19.56, 20.0, 20.47, 20.94] },
  { code: 'P', name: 'Education services', values: [11.01, 11.14, 11.46, 11.78, 12.12, 12.48, 12.85, 13.24, 13.64, 14.05, 14.47, 14.92] },
  { code: 'Q', name: 'Human health and social work activities', values: [13.11, 13.6, 14.11, 14.67, 15.25, 15.88, 16.49, 17.1, 17.83, 18.65, 19.54, 20.43] },
  { code: 'R', name: 'Arts, entertainment and recreation', values: [13.05, 12.44, 12.21, 12.03, 11.86, 11.74, 11.6, 11.4, 11.28, 11.2, 11.18, 11.11] },
  { code: 'S', name: 'Other service activities', values: [4.92, 5.13, 5.37, 5.61, 5.85, 6.1, 6.37, 6.63, 6.91, 7.21, 7.52, 7.83] },
  { code: 'total', name: 'Total', values: [21.41, 22.01, 22.39, 22.78, 23.09, 23.41, 23.75, 24.07, 24.41, 24.8, 25.2, 25.61] },
];

export const SECTOR_CODES = SECTOR_PRODUCTIVITY.map((sector) => sector.code);

export const isSectorCode = (value: unknown): value is string => typeof value === 'string' && SECTOR_CODES.includes(value);

/**
 * The sector's national figure for a year, clamped to the years the model covers (a 2023 reading uses 2024, a
 * 2040 one 2035), and whether that year is a forecast. Null for an unknown sector.
 */
export const nationalProductivity = (code: string, year: number) => {
  const sector = SECTOR_PRODUCTIVITY.find((row) => row.code === code);
  if (!sector) return null;
  const last = BENCHMARK_FIRST_YEAR + sector.values.length - 1;
  const used = Math.min(Math.max(Math.round(year), BENCHMARK_FIRST_YEAR), last);
  return {
    code: sector.code,
    name: sector.name,
    year: used,
    value: sector.values[used - BENCHMARK_FIRST_YEAR],
    forecast: used > BENCHMARK_LAST_ACTUAL,
    clamped: used !== Math.round(year),
    /** Where the sector is heading: 2035 against the year read, for "the sector grows x% by 2035". */
    in2035: sector.values[sector.values.length - 1],
  };
};

/**
 * The organisation's output per person a year (million ₮) against its sector's: the ratio in percent (100 = the
 * national figure). Null when either is missing.
 */
export const compareWithSector = (code: string | null | undefined, year: number, annualPerPersonMillion: number | null) => {
  if (!code) return null;
  const national = nationalProductivity(code, year);
  if (!national) return null;
  return {
    ...national,
    organisation: annualPerPersonMillion,
    ratio: annualPerPersonMillion !== null && national.value > 0 ? Math.round((annualPerPersonMillion / national.value) * 1000) / 10 : null,
  };
};
