/**
 * The checklist of one step (PLAN_V2 M2): short lines ticked off as the work is done, each showing who ticked it
 * and when. Shown in the task window on /tasks and under a step on the project plan. The assignee or a manager
 * may change it (the server checks: project-plan.ts checklistRefusal); anybody who can see the task can read it.
 * Removing a line asks first.
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { ChecklistLine, projectPlanService } from '../../services/projectPlan.service';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';

interface TaskChecklistProps {
  taskId: string;
  /** Whether the viewer may change it: the step is theirs, or they manage tasks. */
  canEdit: boolean;
  /** Names for "ticked by"; an unknown id is shown as it is. */
  nameOf?: (userId: string) => string | undefined;
  /** After every change, with the new counts, so a card can show "2/5". */
  onCountChange?: (counts: { total: number; done: number }) => void;
}

const TaskChecklist = ({ taskId, canEdit, nameOf, onCountChange }: TaskChecklistProps) => {
  const { t, i18n } = useTranslation();
  const [lines, setLines] = useState<ChecklistLine[] | null>(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingRemove, setPendingRemove] = useState<ChecklistLine | null>(null);

  useEffect(() => {
    let cancelled = false;
    projectPlanService
      .checklist(taskId)
      .then((loaded) => !cancelled && setLines(loaded))
      .catch((loadError) => !cancelled && setError(apiErrorMessage(loadError, t)));
    return () => {
      cancelled = true;
    };
  }, [taskId, t]);

  const run = async (change: () => Promise<ChecklistLine[]>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await change();
      setLines(next);
      onCountChange?.({ total: next.length, done: next.filter((line) => line.doneAt).length });
      return true;
    } catch (changeError) {
      setError(apiErrorMessage(changeError, t));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    if (await run(() => projectPlanService.addLine(taskId, draft))) setDraft('');
  };

  const when = (iso: string) =>
    new Date(iso).toLocaleString(i18n.language === 'mn' ? 'mn-MN' : 'en-GB', { dateStyle: 'short', timeStyle: 'short' });
  const done = lines?.filter((line) => line.doneAt).length ?? 0;

  return (
    <section aria-labelledby={`checklist-${taskId}`} className="space-y-2 border-t border-gray-200 pt-4 dark:border-gray-700">
      <h3 id={`checklist-${taskId}`} className="text-sm font-semibold text-gray-900 dark:text-white">
        {t('plan.checklist.title')}
        {lines && lines.length > 0 && (
          <span className="ml-2 font-normal tabular-nums text-gray-500">
            {done}/{lines.length}
          </span>
        )}
      </h3>
      {lines && lines.length === 0 && <p className="text-sm text-gray-500 dark:text-gray-400">{t('plan.checklist.empty')}</p>}
      <ul className="space-y-1">
        {lines?.map((line) => (
          <li key={line.id} className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={!!line.doneAt}
              disabled={!canEdit || busy}
              aria-label={line.text}
              onChange={(event) => run(() => projectPlanService.updateLine(taskId, line.id, { done: event.target.checked }))}
            />
            <span className="flex-1">
              <span className={line.doneAt ? 'text-gray-500 line-through' : 'text-gray-900 dark:text-white'}>{line.text}</span>
              {line.doneAt && (
                <span className="block text-xs text-gray-500 dark:text-gray-400">
                  {t('plan.checklist.doneBy', { name: (line.doneBy && nameOf?.(line.doneBy)) || line.doneBy, when: when(line.doneAt) })}
                </span>
              )}
            </span>
            {canEdit && (
              <button
                type="button"
                className="text-xs text-gray-500 hover:text-red-700 hover:underline"
                aria-label={t('plan.checklist.removeFor', { text: line.text })}
                onClick={() => setPendingRemove(line)}
              >
                {t('plan.checklist.remove')}
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form onSubmit={add} className="flex gap-2">
          <input
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-sm dark:border-gray-600 dark:bg-gray-800"
            value={draft}
            maxLength={300}
            placeholder={t('plan.checklist.placeholder')}
            aria-label={t('plan.checklist.placeholder')}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" size="sm" disabled={busy || !draft.trim()}>
            {t('plan.checklist.add')}
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <ConfirmDialog
        isOpen={Boolean(pendingRemove)}
        title={t('plan.checklist.removeTitle')}
        message={pendingRemove?.text ?? ''}
        confirmLabel={t('plan.checklist.remove')}
        destructive
        loading={busy}
        onConfirm={async () => {
          const line = pendingRemove;
          if (line) await run(() => projectPlanService.removeLine(taskId, line.id));
          setPendingRemove(null);
        }}
        onCancel={() => setPendingRemove(null)}
      />
    </section>
  );
};

export default TaskChecklist;
