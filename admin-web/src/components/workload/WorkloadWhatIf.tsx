/**
 * "What if?" for the team's week (the national model's scenario sheet, on a team): tick some of the suggested moves,
 * change somebody's hours for the week (part-time, leave), and compare - each person's load as it is and as it
 * would be, the difference, and what it does to the team (how many over capacity, the heaviest load, how uneven).
 * Nothing is saved: POST /workload/what-if only works it out (backend workload.ts simulateWorkload); the moves are
 * made afterwards with the buttons in MoveSuggestions. Shown under the team's workload, for workload:read.
 */
import { FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { isDemoMode } from '../../services/api';
import { WorkloadWhatIfResult, monitoringService } from '../../services/monitoring.service';
import { MoveSuggestion, workloadService } from '../../services/workload.service';
import Button from '../common/Button';
import Card from '../common/Card';

interface Props {
  members: Array<{ id: string }>;
  nameOf: (userId: string) => string;
}

const WorkloadWhatIf = ({ members, nameOf }: Props) => {
  const { t } = useTranslation();
  const [suggestions, setSuggestions] = useState<MoveSuggestion[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [capacity, setCapacity] = useState<Record<string, string>>({});
  const [result, setResult] = useState<WorkloadWhatIfResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (isDemoMode()) return;
    workloadService.suggestions().then(setSuggestions).catch(() => setSuggestions([]));
  }, []);

  // The demo workspace has no server to work the scenario out.
  if (isDemoMode() || !members.length) return null;

  const compare = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const hours = Object.fromEntries(
        Object.entries(capacity)
          .filter(([, value]) => value !== '')
          .map(([userId, value]) => [userId, Number(value)]),
      );
      const moves = suggestions.filter((move) => chosen.includes(move.taskId)).map((move) => ({ taskId: move.taskId, toUserId: move.toUserId }));
      setResult(await monitoringService.workloadWhatIf({ moves, capacity: hours }));
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };

  const changed = result?.people.filter((person) => person.difference.hours !== 0 || person.baseline.capacity !== person.simulated.capacity) ?? [];
  const sign = (value: number) => `${value > 0 ? '+' : ''}${value}`;

  return (
    <Card title={t('workload.whatIf.title')} subtitle={t('workload.whatIf.hint')}>
      <form onSubmit={compare} className="space-y-4 text-sm">
        {suggestions.length > 0 && (
          <fieldset>
            <legend className="font-medium text-gray-900 dark:text-white">{t('workload.whatIf.moves')}</legend>
            <div className="mt-1 space-y-1">
              {suggestions.map((move) => (
                <label key={move.taskId} className="flex items-center gap-2 text-gray-700 dark:text-gray-300">
                  <input
                    type="checkbox"
                    checked={chosen.includes(move.taskId)}
                    onChange={(e) => setChosen((current) => (e.target.checked ? [...current, move.taskId] : current.filter((id) => id !== move.taskId)))}
                  />
                  {t('workload.whatIf.move', { title: move.title, from: nameOf(move.fromUserId), to: nameOf(move.toUserId), hours: move.hours })}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <fieldset>
          <legend className="font-medium text-gray-900 dark:text-white">{t('workload.whatIf.capacity')}</legend>
          <div className="mt-1 grid gap-2 sm:grid-cols-3">
            {members.map((member) => (
              <label key={member.id} className="flex items-center justify-between gap-2 text-gray-700 dark:text-gray-300">
                <span className="truncate">{nameOf(member.id)}</span>
                <input
                  type="number"
                  min={0}
                  max={80}
                  step={1}
                  placeholder="40"
                  aria-label={t('workload.whatIf.capacityFor', { name: nameOf(member.id) })}
                  className="w-20 rounded-md border border-gray-300 px-2 py-1 dark:border-gray-600 dark:bg-gray-800"
                  value={capacity[member.id] ?? ''}
                  onChange={(e) => setCapacity((current) => ({ ...current, [member.id]: e.target.value }))}
                />
              </label>
            ))}
          </div>
        </fieldset>
        <Button type="submit" size="sm" variant="secondary" loading={busy}>{t('workload.whatIf.compare')}</Button>
      </form>

      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {result && (
        <div className="mt-4 space-y-3 text-sm" data-testid="what-if-result">
          <p className="text-gray-700 dark:text-gray-300">
            {t('workload.whatIf.summary', {
              overBefore: result.baseline.over,
              overAfter: result.simulated.over,
              busiestBefore: result.baseline.busiest,
              busiestAfter: result.simulated.busiest,
              spreadBefore: result.baseline.spread,
              spreadAfter: result.simulated.spread,
            })}
          </p>
          {changed.length ? (
            <table className="min-w-full">
              <thead className="text-left text-xs uppercase text-gray-500">
                <tr>
                  <th className="py-1 pr-4">{t('workload.whatIf.person')}</th>
                  <th className="py-1 pr-4">{t('workload.whatIf.before')}</th>
                  <th className="py-1 pr-4">{t('workload.whatIf.after')}</th>
                  <th className="py-1">{t('workload.whatIf.difference')}</th>
                </tr>
              </thead>
              <tbody>
                {changed.map((person) => (
                  <tr key={person.userId} data-testid="what-if-row">
                    <td className="py-1 pr-4">{nameOf(person.userId)}</td>
                    <td className="py-1 pr-4 tabular-nums">{`${person.baseline.percent}% · ${person.baseline.hours}/${person.baseline.capacity} h`}</td>
                    <td className="py-1 pr-4 tabular-nums">{`${person.simulated.percent}% · ${person.simulated.hours}/${person.simulated.capacity} h`}</td>
                    <td className="py-1 tabular-nums">{`${sign(person.difference.percent)}% · ${sign(person.difference.hours)} h`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-gray-600 dark:text-gray-400">{t('workload.whatIf.nothingChanged')}</p>
          )}
        </div>
      )}
    </Card>
  );
};

export default WorkloadWhatIf;
