/**
 * "Багийн ачаалал": each person's unfinished hours against their week, the fullest first, with their late work, and
 * the moves the server suggests (GET /workload/suggestions) as one press each. Moving gives the task to the other
 * person through the ordinary task update, so the notice, the history and the limits apply as anywhere else.
 */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { apiErrorMessage } from '../../i18n/apiError';
import { MoveSuggestion } from '../../services/workload.service';
import { memberName } from '../../types/people.types';
import Button from '../common/Button';
import Panel from '../common/Panel';
import { BUSY_FROM_PERCENT, WEEKLY_CAPACITY_HOURS } from '../workload/workload';
import type { HomeDay } from './useHomeDay';

/** Rows on the card; everybody is on the progress board. */
const SHOWN = 8;

interface TeamLoadCardProps {
  day: HomeDay;
  assign: (taskId: string, userId: string) => Promise<'given' | 'asked'>;
}

const TeamLoadCard: React.FC<TeamLoadCardProps> = ({ day, assign }) => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!day.team || !day.members) return null;

  const load = new Map(day.team.map((person) => [person.userId, person]));
  const people = day.members
    .filter((member) => member.role !== 'viewer')
    .map((member) => {
      const mine = load.get(member.id);
      return { id: member.id, name: memberName(member), hours: mine?.hours ?? 0, overdue: mine?.overdue ?? 0, percent: mine?.percent ?? 0, capacity: mine?.capacity ?? WEEKLY_CAPACITY_HOURS };
    })
    .sort((a, b) => b.percent - a.percent || b.overdue - a.overdue || a.name.localeCompare(b.name));
  const nameOf = (id: string) => people.find((person) => person.id === id)?.name ?? '-';

  // One line per pair of people: «2 ажлыг шилжүүлэх боломжтой: A → B».
  const pairs = new Map<string, MoveSuggestion[]>();
  (day.moves ?? []).forEach((move) => {
    const key = `${move.fromUserId}>${move.toUserId}`;
    pairs.set(key, [...(pairs.get(key) ?? []), move]);
  });

  const moveAll = async (moves: MoveSuggestion[]) => {
    setBusy(true);
    setError(null);
    try {
      // In turn: each move is weighed by the server against what the one before it left.
      for (const move of moves) await assign(move.taskId, move.toUserId);
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel id="team-load" title={t('teamLoad.title')} padded data-testid="team-load">
      <ul className="-mt-1.5">
        {people.slice(0, SHOWN).map((person) => (
          <li key={person.id} className="py-2.5">
            <div className="flex flex-wrap justify-between gap-x-2.5 text-[15px]">
              <span className="min-w-0 truncate text-gray-900 dark:text-white">{person.name}</span>
              <span className="whitespace-nowrap tabular-nums text-gray-700 dark:text-gray-300">
                {t('teamLoad.hours', { hours: person.hours, capacity: person.capacity })}
                {person.overdue > 0 && <strong className="ml-2.5 text-red-700 dark:text-red-300">{t('teamLoad.late', { count: person.overdue })}</strong>}
              </span>
            </div>
            <div className="mt-[7px] h-2 rounded bg-gray-200 dark:bg-gray-700" aria-hidden="true">
              <div
                className={`h-2 rounded ${person.percent >= BUSY_FROM_PERCENT ? 'bg-orange-700' : 'bg-blue-600'}`}
                style={{ width: `${Math.min(person.percent, 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
      {people.length > SHOWN && (
        <Link to="/progress" className="inline-flex min-h-[44px] items-center text-[15px] font-medium text-blue-700 hover:underline dark:text-blue-300">
          {t('teamLoad.everybody', { count: people.length })}
        </Link>
      )}
      {[...pairs.values()].map((moves) => (
        <div
          key={`${moves[0].fromUserId}>${moves[0].toUserId}`}
          data-testid="team-load-move"
          className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 rounded-lg bg-blue-50 px-3.5 py-3 dark:bg-blue-950/40"
        >
          <span className="min-w-0 flex-1 basis-[170px] text-[15px] text-gray-900 dark:text-white">
            {t('teamLoad.canMove', { count: moves.length, from: nameOf(moves[0].fromUserId), to: nameOf(moves[0].toUserId) })}
          </span>
          <Button type="button" size="touch" variant="outline" className="bg-white dark:bg-gray-800" disabled={busy} onClick={() => void moveAll(moves)}>
            {t('teamLoad.move')}
          </Button>
        </div>
      ))}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
    </Panel>
  );
};

export default TeamLoadCard;
