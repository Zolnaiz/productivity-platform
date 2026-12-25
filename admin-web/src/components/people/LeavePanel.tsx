/**
 * Leave for one person (PLAN_V2 M12): the coming entries, a form to record new ones and a remove button. Used on the
 * account page for my own leave, and on a person's card on the organisation page. Leave lowers the person's hours
 * in the workload week on the server (backend leave.ts), so whoever gives out work sees it without asking.
 *
 * Who may record and remove is decided by the server (leave.service.ts); `canRecord` only hides the form from
 * somebody who would be refused. Somebody else's reason shows as "away" unless the server says more.
 */
import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { LeaveEntry, leaveService, NewLeave } from '../../services/leave.service';
import { localDay } from '../../utils/localDay';
import Button from '../common/Button';
import Card from '../common/Card';
import { useOneSend } from '../../hooks/useOneSend';

const KINDS: Array<NewLeave['kind']> = ['vacation', 'sick', 'training', 'other'];

interface Props {
  /** Whose leave; mine when not given. */
  userId?: string;
  /** Whether the viewer may record and remove leave for this person. */
  canRecord: boolean;
}

const LeavePanel = ({ userId, canRecord }: Props) => {
  const { t } = useTranslation();
  const today = localDay();
  const [entries, setEntries] = useState<LeaveEntry[] | null>(null);
  const [form, setForm] = useState<NewLeave>({ startsOn: today, endsOn: today, kind: 'vacation', note: '' });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  /** The latest question asked: an answer about the person shown before must not land on this one. */
  const asked = useRef(0);

  const load = useCallback(() => {
    const mine = ++asked.current;
    leaveService
      .list({ ...(userId ? { userId } : {}), from: today })
      .then((rows) => {
        if (mine !== asked.current) return;
        setEntries(rows);
        setLoadError(null);
      })
      .catch((failure) => {
        if (mine !== asked.current) return;
        setEntries(null);
        setLoadError(apiErrorMessage(failure, t));
      });
  }, [userId, today, t]);

  useEffect(load, [load]);

  const { sending, sendOnce } = useOneSend();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    try {
      await leaveService.create({ ...form, ...(userId ? { userId } : {}) });
      setMessage({ ok: true, text: t('leave.saved') });
      setForm((current) => ({ ...current, note: '' }));
      load();
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    }
  };

  const remove = async (id: string) => {
    setMessage(null);
    try {
      await leaveService.remove(id);
      load();
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    }
  };

  const field = 'mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white';

  return (
    <Card title={t('leave.title')} subtitle={t('leave.hint')}>
      <ul className="space-y-2 text-sm" data-testid="leave-list">
        {entries?.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-700">
            <span className="text-gray-900 dark:text-white">
              <span className="font-medium">{t(`leave.kind.${entry.kind}`)}</span>{' '}
              {t('leave.span', { from: entry.startsOn, to: entry.endsOn })}
              {entry.note && <span className="text-gray-600 dark:text-gray-400"> · {entry.note}</span>}
            </span>
            {canRecord && (
              <Button type="button" size="sm" variant="ghost" onClick={() => remove(entry.id)}>
                {t('leave.remove')}
              </Button>
            )}
          </li>
        ))}
        {loadError && <li role="alert" className="text-red-700 dark:text-red-300">{loadError}</li>}
        {entries && !entries.length && <li className="text-gray-600 dark:text-gray-400">{t('leave.none')}</li>}
      </ul>

      {canRecord && (
        <form onSubmit={(event) => void sendOnce(() => submit(event))} className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-5">
          <label className="text-gray-700 dark:text-gray-300">
            {t('leave.from')}
            <input type="date" required className={field} value={form.startsOn} onChange={(e) => setForm({ ...form, startsOn: e.target.value })} />
          </label>
          <label className="text-gray-700 dark:text-gray-300">
            {t('leave.to')}
            <input type="date" required className={field} value={form.endsOn} min={form.startsOn} onChange={(e) => setForm({ ...form, endsOn: e.target.value })} />
          </label>
          <label className="text-gray-700 dark:text-gray-300">
            {t('leave.kindLabel')}
            <select className={field} value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as NewLeave['kind'] })}>
              {KINDS.map((kind) => (
                <option key={kind} value={kind}>{t(`leave.kind.${kind}`)}</option>
              ))}
            </select>
          </label>
          <label className="text-gray-700 dark:text-gray-300">
            {t('leave.note')}
            <input type="text" maxLength={200} className={field} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
          </label>
          <div className="flex items-end">
            <Button type="submit" loading={sending}>{t('leave.add')}</Button>
          </div>
        </form>
      )}
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${message.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
          {message.text}
        </p>
      )}
    </Card>
  );
};

export default LeavePanel;
