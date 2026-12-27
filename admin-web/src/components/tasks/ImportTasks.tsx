import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { TASK_IMPORT_MAX, TaskImportResult, taskImportService } from '../../services/taskImport.service';
import { downloadCsv } from '../../utils/csvFile';
import { readSheet } from '../../utils/sheetImport';
import { tasksFromSheet, TaskSheetRow } from '../../utils/taskSheet';
import Button from '../common/Button';

/**
 * Brings in the work an organization already has, from a CSV or Excel file: the file is read in the browser, the
 * server says what is wrong with each line, and only then does the button save the good ones. Opened from TasksPage.
 */
const ImportTasks: React.FC<{ onDone: () => void }> = ({ onDone }) => {
  const { t } = useTranslation();
  const [rows, setRows] = useState<TaskSheetRow[]>([]);
  const [result, setResult] = useState<TaskImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Runs one step with the form held still; what goes wrong is said in its place. */
  const run = async (step: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await step();
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const choose = (file: File) =>
    run(async () => {
      setResult(null);
      const sheet = await readSheet(file).catch(() => null);
      if (!sheet) return setError(t('bulkInvite.unreadable'));
      const read = tasksFromSheet(sheet);
      if (!read) return setError(t('taskImport.noTitle'));
      if (!read.length) return setError(t('bulkInvite.emptyFile'));
      if (read.length > TASK_IMPORT_MAX) return setError(t('taskImport.tooMany', { max: TASK_IMPORT_MAX }));
      setRows(read);
      setResult(await taskImportService.importTasks(read, true));
    });

  const save = () =>
    run(async () => {
      setResult(await taskImportService.importTasks(rows, false));
      onDone();
    });

  const template = () =>
    downloadCsv('tasks.csv', [(['title', 'description', 'project', 'assignee', 'dueDate', 'priority'] as const).map((column) => t(`taskImport.column.${column}`))]);

  const wrong = result?.rows.filter((row) => row.status === 'error') ?? [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-600 dark:text-gray-400">{t('taskImport.help')}</p>
      <Button type="button" variant="secondary" onClick={template}>
        {t('taskImport.template')}
      </Button>
      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
        {t('bulkInvite.file')}
        <input
          type="file"
          accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="mt-1 block w-full text-sm"
          disabled={busy}
          onClick={(event) => {
            // The browser says nothing when the same file is chosen again, and a corrected file has the same name.
            event.currentTarget.value = '';
          }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void choose(file);
          }}
        />
      </label>

      {error && (
        <p className="text-sm text-red-700 dark:text-red-400" role="alert">
          {error}
        </p>
      )}

      {result && (
        <>
          <p className="text-sm text-gray-700 dark:text-gray-300" role="status">
            {t(result.dryRun ? 'taskImport.summary' : 'taskImport.saved', { valid: result.valid, total: result.total })}
            {result.newProjects.length > 0 && ` ${t('taskImport.newProjects', { names: result.newProjects.join(', ') })}`}
          </p>
          {wrong.length > 0 && (
            <ul className="max-h-72 space-y-1 overflow-auto text-sm">
              {wrong.map((row) => (
                <li key={row.row}>
                  {t('taskImport.line', { row: row.row, title: row.title || '—' })}{' '}
                  <span className="text-red-700 dark:text-red-400">{t(`taskImport.error.${row.error}`)}</span>
                </li>
              ))}
            </ul>
          )}
          {result.dryRun && (
            <Button type="button" onClick={() => void save()} disabled={busy || result.valid === 0}>
              {t('taskImport.save', { count: result.valid })}
            </Button>
          )}
        </>
      )}
    </div>
  );
};

export default ImportTasks;
