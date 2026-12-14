/**
 * CSV files the web hands to people: the monthly, period and plan reports, the
 * 5S registers, the organisation sheet and the weekly measurements.
 *
 * One place for the three things every one of them needs, which each page had
 * written out for itself and got partly right:
 *  - quotes doubled inside quoted cells, so a comma or quote in a title stays
 *    in its cell;
 *  - a byte-order mark first, so Excel reads the Mongolian headings as UTF-8
 *    rather than as mojibake (only two of the six copies had one);
 *  - text that would start a spreadsheet formula (=, +, -, @) kept as text, so
 *    a task called "=HYPERLINK(...)" is not run by whoever opens the report.
 *
 * Pure apart from downloadCsv, which needs the DOM. csvFile.test.ts covers it.
 */

export type CsvCell = string | number | null | undefined;

/** Leading characters a spreadsheet takes as the start of a formula. */
const FORMULA_START = /^[=+\-@\t\r]/;
/** A plain signed number or percentage, which is data rather than a formula. */
const SIGNED_NUMBER = /^[+-]?\d+(\.\d+)?%?$/;

/** One cell, quoted, with text that would run as a formula marked as text. */
export const csvCell = (value: CsvCell) => {
  let text = String(value ?? '');
  if (typeof value === 'string' && text.length > 1 && FORMULA_START.test(text) && !SIGNED_NUMBER.test(text)) {
    text = `'${text}`;
  }

  return `"${text.replace(/"/g, '""')}"`;
};

/** The whole file: a byte-order mark, then one line per row. */
export const toCsv = (rows: CsvCell[][]) => `\uFEFF${rows.map((row) => row.map(csvCell).join(',')).join('\n')}`;

/** Saves rows as a CSV file under the name given, as a click on a download link would. */
export const downloadCsv = (fileName: string, rows: CsvCell[][]) => {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
};
