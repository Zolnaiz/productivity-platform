/** API client for POST /tasks/import (backend operations/task-import.service.ts). Administrators only. */
import type { TaskSheetRow } from '../utils/taskSheet';
import { post } from './api';

export interface TaskImportResult {
  dryRun: boolean;
  total: number;
  valid: number;
  /** Projects the file names that are not there yet, and are made with it. */
  newProjects: string[];
  rows: Array<{ row: number; title: string; status: 'ok' | 'error'; error?: string }>;
}

/** The most lines the server takes at once (backend dto/task-import.dto.ts). */
export const TASK_IMPORT_MAX = 1000;

export const taskImportService = {
  /** With `dryRun` the server only says what each line comes to. */
  importTasks: (rows: TaskSheetRow[], dryRun: boolean) => post<TaskImportResult>('/tasks/import', { rows, dryRun }),
};
