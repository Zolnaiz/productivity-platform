/**
 * "Move work" (PLAN_V2 M12): unstarted tasks that could go from somebody over capacity to somebody with room, as the
 * server works them out (backend workload.ts suggestMoves), each with one button that gives the task to the other
 * person through the ordinary task update - so the notice, the history and the limit rule apply as to any other
 * reassignment. Shown under the team's workload on the progress board, for whoever assigns work.
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { operationsService } from '../../services/operations.service';
import { MoveSuggestion, workloadService } from '../../services/workload.service';
import Button from '../common/Button';

interface MoveSuggestionsProps {
  nameOf: (userId: string) => string;
  /** After a move, so the bars above can be read again. */
  onMoved?: () => void;
}

const MoveSuggestions = ({ nameOf, onMoved }: MoveSuggestionsProps) => {
  const { t } = useTranslation();
  const [moves, setMoves] = useState<MoveSuggestion[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      workloadService
        .suggestions()
        .then(setMoves)
        .catch(() => setMoves([])),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  if (!moves.length && !error) return null;

  const move = async (suggestion: MoveSuggestion) => {
    setBusy(suggestion.taskId);
    setError(null);
    try {
      await operationsService.updateTask(suggestion.taskId, { assigneeId: suggestion.toUserId });
      await load();
      onMoved?.();
    } catch (moveError) {
      setError(apiErrorMessage(moveError, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mt-4 border-t border-gray-200 pt-3 dark:border-gray-700" aria-label={t('workload.moves.title')} data-testid="move-suggestions">
      <h3 className="text-sm font-semibold text-gray-900 dark:text-white">{t('workload.moves.title')}</h3>
      <p className="text-xs text-gray-600 dark:text-gray-400">{t('workload.moves.hint')}</p>
      <ul className="mt-2 space-y-2">
        {moves.map((suggestion) => (
          <li key={suggestion.taskId} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 p-2 text-sm dark:border-gray-700">
            <span>
              <span className="font-medium text-gray-900 dark:text-white">{suggestion.title}</span>{' '}
              <span className="text-gray-600 dark:text-gray-300">
                {t('workload.moves.line', {
                  hours: suggestion.hours,
                  from: nameOf(suggestion.fromUserId),
                  fromPercent: suggestion.fromPercent,
                  to: nameOf(suggestion.toUserId),
                  toPercent: suggestion.toPercent,
                })}
              </span>
            </span>
            <Button type="button" size="sm" disabled={busy !== null} onClick={() => move(suggestion)}>
              {t('workload.moves.move', { name: nameOf(suggestion.toUserId) })}
            </Button>
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </section>
  );
};

export default MoveSuggestions;
