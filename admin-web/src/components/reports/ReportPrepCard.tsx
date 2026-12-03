/**
 * K5 on the monthly report: how long preparing a month's report takes, by hand (the baseline, before the system)
 * and with the system, and how much shorter the system's is (thesis table `kpi`; rules in backend
 * operations/report-prep.ts). The work happens outside the records, so whoever prepares the report writes the time
 * down here; everybody who reads reports sees the means and the count behind them, never a colleague's own time.
 *
 * `canRecord` (reports:close) only hides the form from somebody the server would refuse.
 */
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { MethodFigure, PrepMethod, PrepOverview, reportPrepService } from '../../services/reportPrep.service';
import Button from '../common/Button';
import Card from '../common/Card';

interface Props {
  /** The month on the page, YYYY-MM: what a new time is recorded for. */
  month: string;
  canRecord: boolean;
}

const ReportPrepCard = ({ month, canRecord }: Props) => {
  const { t } = useTranslation();
  const [overview, setOverview] = useState<PrepOverview | null>(null);
  const [method, setMethod] = useState<PrepMethod>('system');
  const [minutes, setMinutes] = useState('');
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    reportPrepService
      .overview()
      .then(setOverview)
      .catch((failure) => setMessage({ ok: false, text: apiErrorMessage(failure, t) }));
  }, [t]);

  useEffect(load, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    try {
      await reportPrepService.save({ period: month, method, minutes: Number(minutes), note: note.trim() });
      setMinutes('');
      setNote('');
      setMessage({ ok: true, text: t('reportPrep.saved') });
      load();
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    }
  };

  const remove = async (id: string) => {
    setMessage(null);
    try {
      await reportPrepService.remove(id);
      load();
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    }
  };

  /** One method's mean, or "not timed yet"; the count says how many reports it stands on. */
  const figure = (key: PrepMethod, value: MethodFigure) => (
    <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700" data-testid={`prep-${key}`}>
      <p className="text-xs text-gray-600 dark:text-gray-400">{t(`reportPrep.method.${key}`)}</p>
      <p className="text-xl font-semibold text-gray-900 dark:text-white">
        {value.mean === null ? t('reportPrep.noData') : t('reportPrep.minutes', { value: value.mean })}
      </p>
      {value.count > 0 && <p className="text-xs text-gray-600 dark:text-gray-400">{t('reportPrep.count', { count: value.count })}</p>}
    </div>
  );

  const field = 'mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white';
  const summary = overview?.summary;

  return (
    <Card title={t('reportPrep.title')} subtitle={t('reportPrep.hint')}>
      {summary && (
        <div className="grid gap-3 sm:grid-cols-3">
          {figure('manual', summary.manual)}
          {figure('system', summary.system)}
          <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700" data-testid="prep-reduction">
            <p className="text-xs text-gray-600 dark:text-gray-400">{t('reportPrep.reduction')}</p>
            <p className="text-xl font-semibold text-gray-900 dark:text-white">
              {summary.reduction === null ? t('reportPrep.needBoth') : `${summary.reduction}%`}
            </p>
          </div>
        </div>
      )}

      {canRecord && (
        <form onSubmit={submit} className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-gray-700 dark:text-gray-300">
            {t('reportPrep.methodLabel')}
            <select className={field} value={method} onChange={(e) => setMethod(e.target.value as PrepMethod)}>
              <option value="manual">{t('reportPrep.method.manual')}</option>
              <option value="system">{t('reportPrep.method.system')}</option>
            </select>
          </label>
          <label className="text-gray-700 dark:text-gray-300">
            {t('reportPrep.minutesLabel', { month })}
            <input
              type="number"
              required
              min={1}
              max={2400}
              step={1}
              className={field}
              value={minutes}
              onChange={(e) => setMinutes(e.target.value)}
            />
          </label>
          <label className="text-gray-700 dark:text-gray-300">
            {t('reportPrep.note')}
            <input type="text" maxLength={200} className={field} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="flex items-end">
            <Button type="submit">{t('reportPrep.save')}</Button>
          </div>
        </form>
      )}

      {!!overview?.mine.length && (
        <ul className="mt-4 space-y-1 text-sm" data-testid="prep-mine">
          <li className="text-xs font-medium text-gray-600 dark:text-gray-400">{t('reportPrep.mine')}</li>
          {overview.mine.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 text-gray-900 dark:text-white">
              <span>
                {row.period} · {t(`reportPrep.method.${row.method}`)} · {t('reportPrep.minutes', { value: row.minutes })}
                {row.note && <span className="text-gray-600 dark:text-gray-400"> · {row.note}</span>}
              </span>
              {canRecord && (
                <Button type="button" size="sm" variant="ghost" onClick={() => remove(row.id)}>
                  {t('reportPrep.remove')}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {message && (
        <p
          role={message.ok ? 'status' : 'alert'}
          className={`mt-2 text-sm ${message.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}
        >
          {message.text}
        </p>
      )}
    </Card>
  );
};

export default ReportPrepCard;
