/**
 * Tasks out of a spreadsheet (sheetImport.ts reads the file): finds the columns by their headings, in Mongolian or
 * English, and puts days and priorities the way the server reads them. What it cannot make sense of is passed on as it
 * is written, so the server says so beside that line instead of the line being quietly changed.
 */
import type { Sheet } from './sheetImport';

export interface TaskSheetRow {
  title: string;
  description?: string;
  project?: string;
  assignee?: string;
  dueDate?: string;
  priority?: string;
}

const COLUMNS: Record<keyof TaskSheetRow, RegExp> = {
  title: /^(title|task|name|ажил|ажлын нэр|нэр|гарчиг)$/i,
  description: /^(description|details|notes?|тайлбар|дэлгэрэнгүй)$/i,
  project: /^(project|төсөл)$/i,
  assignee: /^(assignee|owner|responsible|person|хариуцагч|хариуцах хүн|хариуцсан хүн|ажилтан)$/i,
  dueDate: /^(due|due date|deadline|хугацаа|дуусах хугацаа|дуусах огноо|огноо)$/i,
  priority: /^(priority|ач холбогдол|эрэмбэ)$/i,
};

const PRIORITY_WORDS: Record<string, string> = {
  бага: 'low', дунд: 'medium', энгийн: 'medium', normal: 'medium', өндөр: 'high', яаралтай: 'high', urgent: 'high',
};

/** The days Excel counts from; it keeps a date as the number of days since. */
const EXCEL_START = Date.UTC(1899, 11, 30);

/** 2026-12-31 out of Excel's day number, 2026.12.31, 2026/12/31 or a date with a time; anything else as it came. */
export const dayFromCell = (cell: string): string => {
  const text = cell.trim();
  // From 1995 to 2104: a smaller or larger number is not meant as a day.
  if (/^\d{5}(\.\d+)?$/.test(text) && Number(text) >= 34700 && Number(text) < 75000) {
    return new Date(EXCEL_START + Math.floor(Number(text)) * 86_400_000).toISOString().slice(0, 10);
  }
  const written = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})\.?(?:[ T].*)?$/.exec(text);
  return written ? `${written[1]}-${written[2].padStart(2, '0')}-${written[3].padStart(2, '0')}` : text;
};

/** The lines under the headings, or null when no heading says which column is the task. */
export const tasksFromSheet = (sheet: Sheet): TaskSheetRow[] | null => {
  const headings = (sheet[0] ?? []).map((heading) => heading.trim());
  const at = (column: keyof TaskSheetRow) => headings.findIndex((heading) => COLUMNS[column].test(heading));
  if (at('title') < 0) return null;

  return sheet.slice(1).map((line) => {
    const cell = (column: keyof TaskSheetRow) => (line[at(column)] ?? '').trim();
    const priority = cell('priority').toLowerCase();
    return {
      title: cell('title'),
      description: cell('description'),
      project: cell('project'),
      assignee: cell('assignee'),
      dueDate: dayFromCell(cell('dueDate')),
      priority: PRIORITY_WORDS[priority] ?? priority,
    };
  });
};
