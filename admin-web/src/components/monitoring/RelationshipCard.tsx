/**
 * "Does this move with that?": one indicator against up to three others over the months all of them were measured,
 * by least squares with p-values (the national model's regressions, on an organisation's months; backend
 * me-framework.ts relationship). Below twelve months the server gives no figures and this says how many there are:
 * a p-value from five points gives confidence nobody has earned.
 */
import { FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { Indicator, Relationship, monitoringService } from '../../services/monitoring.service';
import Button from '../common/Button';
import Card from '../common/Card';

/** The level below which a coefficient is read as more than chance. */
const SIGNIFICANT = 0.05;

const RelationshipCard = ({ indicators }: { indicators: Indicator[] }) => {
  const { t } = useTranslation();
  const [y, setY] = useState('');
  const [xs, setXs] = useState<string[]>([]);
  const [result, setResult] = useState<Relationship | null>(null);
  const [error, setError] = useState('');
  const nameOf = (id: string) => indicators.find((indicator) => indicator.id === id)?.name ?? id;

  const run = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setResult(null);
    try {
      setResult(await monitoringService.relationship(y, xs));
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    }
  };

  if (indicators.length < 2) return null;
  const field = 'mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white';

  return (
    <Card title={t('monitoring.relationship.title')} subtitle={t('monitoring.relationship.hint')}>
      <form onSubmit={run} className="grid gap-3 text-sm sm:grid-cols-3">
        <label className="text-gray-700 dark:text-gray-300">
          {t('monitoring.relationship.outcome')}
          <select required className={field} value={y} onChange={(e) => { setY(e.target.value); setXs((current) => current.filter((id) => id !== e.target.value)); }}>
            <option value="" />
            {indicators.map((indicator) => (
              <option key={indicator.id} value={indicator.id}>{indicator.name}</option>
            ))}
          </select>
        </label>
        <fieldset className="text-gray-700 dark:text-gray-300 sm:col-span-2">
          <legend>{t('monitoring.relationship.drivers')}</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {indicators.filter((indicator) => indicator.id !== y).map((indicator) => (
              <label key={indicator.id} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={xs.includes(indicator.id)}
                  disabled={!xs.includes(indicator.id) && xs.length >= 3}
                  onChange={(e) => setXs((current) => (e.target.checked ? [...current, indicator.id] : current.filter((id) => id !== indicator.id)))}
                />
                {indicator.name}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="sm:col-span-3">
          <Button type="submit" size="sm" disabled={!y || !xs.length}>{t('monitoring.relationship.run')}</Button>
        </div>
      </form>

      {error && <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
      {result && !result.regression && (
        <p className="mt-3 text-sm text-gray-700 dark:text-gray-300" data-testid="relationship-short">
          {t('monitoring.relationship.tooFew', { count: result.observations })}
        </p>
      )}
      {result?.regression && (
        <div className="mt-3 overflow-x-auto" data-testid="relationship-result">
          <p className="text-sm text-gray-700 dark:text-gray-300">
            {t('monitoring.relationship.fit', {
              n: result.regression.n,
              r2: result.regression.rSquared.toFixed(2),
            })}
          </p>
          <table className="mt-2 min-w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="py-1 pr-4">{t('monitoring.relationship.variable')}</th>
                <th className="py-1 pr-4">{t('monitoring.relationship.estimate')}</th>
                <th className="py-1 pr-4">p</th>
                <th className="py-1">{t('monitoring.relationship.reading')}</th>
              </tr>
            </thead>
            <tbody>
              {result.regression.coefficients.slice(1).map((coefficient) => (
                <tr key={coefficient.name}>
                  <td className="py-1 pr-4">{nameOf(coefficient.name)}</td>
                  <td className="py-1 pr-4 tabular-nums">{coefficient.estimate.toFixed(3)}</td>
                  <td className="py-1 pr-4 tabular-nums">{coefficient.p === null ? '-' : coefficient.p.toFixed(3)}</td>
                  <td className="py-1">
                    {coefficient.p !== null && coefficient.p < SIGNIFICANT ? t('monitoring.relationship.significant') : t('monitoring.relationship.notShown')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-xs text-gray-600 dark:text-gray-400">{t('monitoring.relationship.caveat')}</p>
        </div>
      )}
    </Card>
  );
};

export default RelationshipCard;
