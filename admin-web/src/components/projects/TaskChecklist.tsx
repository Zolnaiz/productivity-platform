/**
 * The checklist of one step (PLAN_V2 M2): short lines ticked off as the work is done, each showing who ticked it
 * and when. Shown in the task window on /tasks and under a step on the project plan. The assignee or a manager
 * may change it (the server checks: project-plan.ts checklistRefusal); anybody who can see the task can read it.
 * Removing a line asks first.
 */
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { ChecklistLine, projectPlanService } from '../../services/projectPlan.service';
import { stampDayTime } from '../../utils/localDay';
import Button from '../common/Button';
import ConfirmDialog from '../common/ConfirmDialog';

interface TaskChecklistProps {
  taskId: string;
  /** What the lines are called; "Checklist" unless the task is a fix ("What to fix"). */
  title?: string;
  /** Whether the viewer may change it: the step is theirs, or they manage tasks. */
  canEdit: boolean;
  /** Names for "ticked by"; an unknown id is shown as it is. */
  nameOf?: (userId: string) => string | undefined;
  /** After every change, with the new counts, so a card can show "2/5". */
  onCountChange?: (counts: { total: number; done: number }) => void;
  /** Marks a line as new: found today on top of what was already being put right. */
  isNew?: (line: ChecklistLine) => boolean;
}

const TaskChecklist = ({ taskId, title, canEdit, nameOf, onCountChange, isNew }: TaskChecklistProps) => {
  const { t } = useTranslation();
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

  const done = lines?.filter((line) => line.doneAt).length ?? 0;

  return (
    <section aria-labelledby={`checklist-${taskId}`} className="space-y-2 border-t border-gray-200 pt-4 dark:border-gray-700">
      <h3 id={`checklist-${taskId}`} className="flex justify-between text-[15px] font-semibold text-gray-900 dark:text-white">
        {title ?? t('plan.checklist.title')}
        {lines && lines.length > 0 && (
          <span className="font-medium tabular-nums text-gray-600 dark:text-gray-400">
            {done} / {lines.length}
          </span>
        )}
      </h3>
      {lines && lines.length === 0 && <p className="text-sm text-gray-600 dark:text-gray-400">{t('plan.checklist.empty')}</p>}
      <ul>
        {lines?.map((line) => (
          <li key={line.id} className="flex items-center gap-1">
            <label className="flex min-h-[44px] min-w-0 flex-1 items-center gap-3 py-1 text-[15px]">
              <input
                type="checkbox"
                className="h-5 w-5 shrink-0 accent-blue-600"
                checked={!!line.doneAt}
                disabled={!canEdit || busy}
                aria-label={line.text}
                onChange={(event) => run(() => projectPlanService.updateLine(taskId, line.id, { done: event.target.checked }))}
              />
              <span className="min-w-0 flex-1 break-words">
                <span className={line.doneAt ? 'text-gray-600 line-through dark:text-gray-400' : 'text-gray-900 dark:text-white'}>{line.text}</span>
                {line.doneAt && (
                  <span className="block text-[13px] text-gray-600 dark:text-gray-400">
                    {t('plan.checklist.doneBy', { name: (line.doneBy && nameOf?.(line.doneBy)) || line.doneBy, when: stampDayTime(line.doneAt) })}
                  </span>
                )}
              </span>
              {isNew?.(line) && <span className="text-[13px] text-gray-600 dark:text-gray-400">{t('plan.checklist.new')}</span>}
            </label>
            {canEdit && (
              <button
                type="button"
                className="inline-flex h-11 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 hover:text-red-700 dark:text-gray-400 dark:hover:bg-gray-700"
                aria-label={t('plan.checklist.removeFor', { text: line.text })}
                title={t('plan.checklist.remove')}
                onClick={() => setPendingRemove(line)}
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form onSubmit={add} className="flex gap-2">
          <input
            className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 text-[15px] placeholder:text-gray-500 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/30 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:placeholder:text-gray-400"
            value={draft}
            maxLength={300}
            placeholder={t('plan.checklist.placeholder')}
            aria-label={t('plan.checklist.placeholder')}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" size="touch" variant="outline" disabled={busy || !draft.trim()}>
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
