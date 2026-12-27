/**
 * CSV files the server writes: HR analytics (operations/hr-analytics.service.ts) and an organization's whole export
 * (operations/organization-export.service.ts). Every cell is quoted.
 *
 * Text people typed that a spreadsheet would run as a formula (=, +, -, @ first) is marked as text with a leading
 * apostrophe; plain signed numbers are left alone. Whoever sends the file puts the byte-order mark in front. The
 * web's own files follow the same rules (admin-web/src/utils/csvFile.ts).
 */
export type CsvCell = string | number | null;

const cell = (value: CsvCell) => {
  let text = String(value ?? '');
  if (typeof value === 'string' && text.length > 1 && /^[=+\-@\t\r]/.test(text) && !/^[+-]?\d+(\.\d+)?%?$/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
};

/** One line, without its line break. */
export const csvLine = (row: CsvCell[]) => row.map(cell).join(',');

/** A whole file: a header and one line per row. */
export const toCsv = (header: string[], rows: CsvCell[][]) => [header, ...rows].map(csvLine).join('\n');
