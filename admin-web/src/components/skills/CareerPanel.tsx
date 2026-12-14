/**
 * "My career" (PLAN_V2 M7), a tab of the Skills page: the position I aim for, each of its requirements met or not,
 * and - once all are met - the button that sends the promotion request into the approval matrix. A request already
 * waiting is shown instead of the button. The server decides when it may be sent (backend career.ts).
 */
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { Career, careerService } from '../../services/career.service';
import { PositionNeeds } from '../../services/skills.service';
import Button from '../common/Button';
import { dayOfStamp } from '../../utils/localDay';

const CareerPanel = ({ positions }: { positions: PositionNeeds[] }) => {
  const { t } = useTranslation();
  const [career, setCareer] = useState<Career | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    careerService.mine().then(setCareer).catch((failure) => setError(apiErrorMessage(failure, t)));
  }, [t]);

  const run = async (step: () => Promise<Career>) => {
    setError(null);
    try {
      setCareer(await step());
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    }
  };

  const describe = (item: Career['items'][number]) =>
    item.kind === 'skill' || item.kind === 'certificate' || item.kind === 'training'
      ? t(`career.item.${item.kind}`, { name: item.name, current: item.current, required: item.required })
      : t(`career.item.${item.kind}`, { current: item.current, required: item.required });

  return (
    <div className="space-y-4">
      <p className="text-sm text-gray-700 dark:text-gray-300">
        {t('career.now', { position: career?.position ?? '-' })}
      </p>
      <label className="block text-sm text-gray-700 dark:text-gray-300">
        {t('career.target')}
        <select
          className="mt-1 block w-full max-w-md rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800"
          value={career?.target ?? ''}
          onChange={(event) => run(() => careerService.setTarget(event.target.value || null))}
        >
          <option value="">{t('career.noTarget')}</option>
          {positions.map((row) => (
            <option key={row.position} value={row.position}>
              {row.position}
              {row.gradeBand ? ` (${row.gradeBand})` : ''}
            </option>
          ))}
        </select>
      </label>

      {career?.target && (
        <ul className="space-y-1 text-sm" data-testid="career-checklist">
          {career.items.map((item, index) => (
            <li key={index} className="flex items-center gap-2">
              <span aria-hidden="true" className={item.met ? 'text-green-600' : 'text-gray-400'}>{item.met ? '✔' : '○'}</span>
              <span className={item.met ? 'text-gray-900 dark:text-white' : 'text-gray-700 dark:text-gray-300'}>{describe(item)}</span>
              <span className="sr-only">{item.met ? t('career.met') : t('career.notMet')}</span>
            </li>
          ))}
          {!career.items.length && <li className="text-gray-600 dark:text-gray-400">{t('career.nothingSet')}</li>}
        </ul>
      )}

      {career?.waitingRequest && <p role="status" className="text-sm text-blue-800 dark:text-blue-200">{t('career.waiting', { date: dayOfStamp(career.waitingRequest.submittedAt) })}</p>}
      {career?.ready && (
        <div className="flex flex-wrap items-end gap-2">
          <input
            className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-2 text-sm dark:border-gray-600 dark:bg-gray-800"
            placeholder={t('career.reason')}
            aria-label={t('career.reason')}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          <Button type="button" onClick={() => run(() => careerService.apply(reason))}>{t('career.apply')}</Button>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
};

export default CareerPanel;
