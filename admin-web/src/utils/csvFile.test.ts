/** Unit test for csvFile.ts: quoting, the byte-order mark and formula-looking text. */
import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csvFile';

describe('csvFile', () => {
  it('quotes every cell and doubles the quotes inside it', () => {
    expect(csvCell('Bolt, "M8"')).toBe('"Bolt, ""M8"""');
    expect(csvCell(12.5)).toBe('"12.5"');
    expect(csvCell(undefined)).toBe('""');
  });

  it('keeps text that would start a formula as text', () => {
    // Somebody naming a task "=HYPERLINK(...)" must not have it run in the
    // spreadsheet of whoever opens the report.
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe('"\'=HYPERLINK(""http://x"",""y"")"');
    expect(csvCell('@SUM(A1)')).toBe('"\'@SUM(A1)"');
    expect(csvCell('+1-555')).toBe('"\'+1-555"');
  });

  it('leaves numbers, percentages and a lone dash as they are', () => {
    expect(csvCell(-4)).toBe('"-4"');
    expect(csvCell('-4.5')).toBe('"-4.5"');
    expect(csvCell('+12%')).toBe('"+12%"');
    expect(csvCell('-')).toBe('"-"');
  });

  it('starts the file with a byte-order mark so Excel reads Mongolian as UTF-8', () => {
    expect(toCsv([['Сар', 'Утга'], ['2026-12', 4]])).toBe('\uFEFF"Сар","Утга"\n"2026-12","4"');
  });
});
