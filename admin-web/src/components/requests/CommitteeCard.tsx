/**
 * The committee's members (PLAN_V2 M5 "комисс"), for an administrator on /requests. A request type whose earlier step
 * is "the committee" waits there until a majority of these people approve (backend operations/approvals.ts). The
 * members are picked from the organisation's people; saving replaces the list. Requests already at a committee step
 * keep the members they had, which the hint says.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../common/Button';
import Card from '../common/Card';
import { apiErrorMessage } from '../../i18n/apiError';
import { committeeMajority, requestsService } from '../../services/requests.service';
import { memberName, TeamUser } from '../../types/people.types';

interface Props {
  /** The organisation's active people, already loaded by the page. */
  people: TeamUser[];
}

const CommitteeCard: React.FC<Props> = ({ people }) => {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [saved, setSaved] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    requestsService
      .committee()
      .then(({ members }) => {
        const ids = members.map((member) => member.id);
        setChosen(ids);
        setSaved(ids);
      })
      .catch((error) => setMessage({ tone: 'error', text: apiErrorMessage(error, t) }));
  }, [t]);

  const toggle = (id: string) => setChosen((current) => (current?.includes(id) ? current.filter((one) => one !== id) : [...(current ?? []), id]));

  const save = async () => {
    if (!chosen) return;
    setBusy(true);
    setMessage(null);
    try {
      const { members } = await requestsService.setCommittee(chosen);
      const ids = members.map((member) => member.id);
      setChosen(ids);
      setSaved(ids);
      setMessage({ tone: 'ok', text: t('requests.committee.saved', { count: ids.length }) });
    } catch (error) {
      setMessage({ tone: 'error', text: apiErrorMessage(error, t) });
    } finally {
      setBusy(false);
    }
  };

  const changed = chosen !== null && (chosen.length !== saved.length || chosen.some((id) => !saved.includes(id)));

  return (
    <Card title={t('requests.committee.title')} subtitle={t('requests.committee.hint')} loading={chosen === null}>
      <fieldset className="grid gap-1 sm:grid-cols-3" aria-label={t('requests.committee.title')}>
        {people.map((person) => (
          <label key={person.id} className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
            <input type="checkbox" checked={chosen?.includes(person.id) ?? false} onChange={() => toggle(person.id)} />
            {memberName(person)}
          </label>
        ))}
      </fieldset>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <Button type="button" size="sm" disabled={busy || !changed} onClick={save}>
          {t('requests.committee.save')}
        </Button>
        {chosen && chosen.length > 0 && (
          <span className="text-sm text-gray-600 dark:text-gray-400">{t('requests.committee.majority', { needed: committeeMajority(chosen.length), of: chosen.length })}</span>
        )}
        {message && (
          <span role={message.tone === 'error' ? 'alert' : 'status'} className={message.tone === 'error' ? 'text-sm text-red-700 dark:text-red-300' : 'text-sm text-green-700 dark:text-green-300'}>
            {message.text}
          </span>
        )}
      </div>
    </Card>
  );
};

export default CommitteeCard;
