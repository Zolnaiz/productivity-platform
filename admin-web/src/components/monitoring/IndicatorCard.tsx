/**
 * One indicator on the monitoring page: where it stands (latest, change, the path's value, the target, the status),
 * its chart, the month's value to type when it is typed, and a what-if: "at x% a month, would it get there?" -
 * the forecast at that growth beside its own and the difference (backend me-framework.ts simulateIndicator).
 */
import { FormEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { Indicator, Simulation, monitoringService } from '../../services/monitoring.service';
import Button from '../common/Button';
import IndicatorChart from './IndicatorChart';
import { chartRows, formatChange, formatValue, statusTone, valueIn } from './monitoringRules';

interface Props {
  indicator: Indicator;
  /** The organisation's current month: what a typed value is for. */
  month: string;
  departmentName?: string;
  canType: boolean;
  canEdit: boolean;
  onChanged: () => void;
  onEdit: () => void;
  onRemove: () => void;
}

const IndicatorCard = ({ indicator, month, departmentName, canType, canEdit, onChanged, onEdit, onRemove }: Props) => {
  const { t } = useTranslation();
  const typed = valueIn(indicator.series, month);
  const [value, setValue] = useState(typed === null ? '' : String(typed));
  const [growth, setGrowth] = useState('');
  const [simulation, setSimulation] = useState<Simulation | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const reading = indicator.reading;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    try {
      await monitoringService.saveValue(indicator.id, month, Number(value));
      setMessage({ ok: true, text: t('monitoring.saved') });
      onChanged();
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    }
  };

  const simulate = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    try {
      setSimulation(await monitoringService.simulate(indicator.id, Number(growth)));
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    }
  };

  const figure = (name: string, text: string) => (
    <div>
      <dt className="text-xs text-gray-500 dark:text-gray-400">{name}</dt>
      <dd className="font-medium tabular-nums text-gray-900 dark:text-white">{text}</dd>
    </div>
  );

  return (
    <article className="rounded-lg border border-gray-200 p-4 dark:border-gray-700" data-testid={`indicator-${indicator.id}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-medium text-gray-900 dark:text-white">{indicator.name}</h3>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t(`monitoring.source.${indicator.source}`)}
            {departmentName ? ` · ${departmentName}` : ''}
            {indicator.weight === 0 ? ` · ${t('monitoring.notInIndex')}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusTone(reading.status)}`}>{t(`monitoring.status.${reading.status}`)}</span>
          {canEdit && (
            <>
              <Button type="button" size="sm" variant="ghost" onClick={onEdit}>{t('monitoring.edit')}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={onRemove}>{t('common.delete')}</Button>
            </>
          )}
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
        {figure(t('monitoring.latest'), reading.latest ? `${formatValue(reading.latest.value, indicator.unit)} (${reading.latest.period})` : '-')}
        {figure(t('monitoring.change'), formatChange(reading.change))}
        {figure(t('monitoring.expected'), formatValue(reading.expected, indicator.unit))}
        {figure(
          t('monitoring.target'),
          indicator.targetPeriod ? `${formatValue(indicator.targetValue, indicator.unit)} (${indicator.targetPeriod})` : '-',
        )}
        {figure(t('monitoring.atTarget'), formatValue(reading.atTarget, indicator.unit))}
      </dl>

      <div className="mt-3">
        <IndicatorChart rows={chartRows(indicator, simulation)} unit={indicator.unit} />
      </div>

      <div className="mt-3 flex flex-wrap gap-4">
        {canType && indicator.source === 'manual' && (
          <form onSubmit={save} className="flex items-end gap-2 text-sm">
            <label className="text-gray-700 dark:text-gray-300">
              {t('monitoring.valueFor', { month })}
              <input
                type="number"
                step="any"
                required
                className="mt-1 block w-32 rounded-md border border-gray-300 px-2 py-1 dark:border-gray-600 dark:bg-gray-800"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
            <Button type="submit" size="sm">{t('common.save')}</Button>
          </form>
        )}
        {reading.latest && (
          <form onSubmit={simulate} className="flex items-end gap-2 text-sm">
            <label className="text-gray-700 dark:text-gray-300">
              {t('monitoring.whatIfGrowth')}
              <input
                type="number"
                step="0.1"
                min={-50}
                max={100}
                required
                className="mt-1 block w-24 rounded-md border border-gray-300 px-2 py-1 dark:border-gray-600 dark:bg-gray-800"
                value={growth}
                onChange={(e) => setGrowth(e.target.value)}
              />
            </label>
            <Button type="submit" size="sm" variant="secondary">{t('monitoring.tryIt')}</Button>
          </form>
        )}
      </div>

      {simulation && (
        <p className="mt-2 text-sm text-gray-700 dark:text-gray-300" data-testid="simulation-result">
          {t('monitoring.whatIfResult', {
            growth: simulation.monthlyGrowth,
            simulated: formatValue(simulation.simulated.atTarget, indicator.unit),
            baseline: formatValue(simulation.baseline.atTarget, indicator.unit),
            status: t(`monitoring.status.${simulation.simulated.status}`),
          })}
        </p>
      )}
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${message.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
          {message.text}
        </p>
      )}
    </article>
  );
};

export default IndicatorCard;
