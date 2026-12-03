/**
 * Productivity by department (backend productivity-accounts.ts): for the month chosen, each department's output,
 * hours, people, output per hour and per person, payroll share, growth, share of the organisation's output and its
 * gap to the best department (100); the organisation's output per hour month by month; the month's output to type;
 * and the organisation set beside its sector's national labour productivity (national-benchmark.ts).
 */
import { FormEvent, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiErrorMessage } from '../../i18n/apiError';
import { Productivity, monitoringService } from '../../services/monitoring.service';
import Button from '../common/Button';
import Card from '../common/Card';
import IndicatorChart from './IndicatorChart';
import { formatChange, formatValue } from './monitoringRules';

interface Props {
  canType: boolean;
  canSetSector: boolean;
}

const field = 'mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 text-sm dark:border-gray-600 dark:bg-gray-800 dark:text-white';

const ProductivityPanel = ({ canType, canSetSector }: Props) => {
  const { t } = useTranslation();
  const [data, setData] = useState<Productivity | null>(null);
  const [month, setMonth] = useState('');
  const [entry, setEntry] = useState({ departmentId: '', output: '', payroll: '', note: '' });
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = () =>
    monitoringService
      .productivity()
      .then((next) => {
        setData(next);
        if (next) setMonth((current) => current || next.months[next.months.length - 1]);
      })
      .catch((failure) => setMessage({ ok: false, text: apiErrorMessage(failure, t) }));

  useEffect(() => void load(), []);

  if (!data) {
    return message ? <p role="alert" className="text-sm text-red-600 dark:text-red-400">{message.text}</p> : null;
  }

  const nameOf = (id: string) => data.departments.find((department) => department.id === id)?.name ?? id;
  const rows = data.rows.filter((row) => row.period === month);
  const organisation = data.organisation.find((row) => row.period === month);
  const comparison = data.benchmark.comparison;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    try {
      await monitoringService.saveOutput(entry.departmentId, month, {
        output: Number(entry.output),
        payroll: entry.payroll === '' ? null : Number(entry.payroll),
        note: entry.note,
      });
      setEntry({ departmentId: '', output: '', payroll: '', note: '' });
      setMessage({ ok: true, text: t('monitoring.saved') });
      await load();
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    }
  };

  const changeSector = async (sector: string) => {
    setMessage(null);
    try {
      await monitoringService.setSector(sector || null);
      await load();
    } catch (failure) {
      setMessage({ ok: false, text: apiErrorMessage(failure, t) });
    }
  };

  const chart = data.organisation
    .filter((row) => row.perHour !== null)
    .map((row) => ({ period: row.period, actual: row.perHour, forecast: null, path: null, simulated: null }));

  return (
    <div className="space-y-6">
      <Card title={t('monitoring.productivity.title')} subtitle={t('monitoring.productivity.hint')}>
        <label className="text-sm text-gray-700 dark:text-gray-300">
          {t('monitoring.productivity.month')}
          <select className={`${field} w-40`} value={month} onChange={(e) => setMonth(e.target.value)}>
            {[...data.months].reverse().map((period) => (
              <option key={period} value={period}>{period}</option>
            ))}
          </select>
        </label>

        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="text-left text-xs font-medium uppercase text-gray-500">
              <tr>
                <th className="py-2 pr-4">{t('monitoring.productivity.department')}</th>
                <th className="py-2 pr-4">{t('monitoring.productivity.output')}</th>
                <th className="py-2 pr-4">{t('monitoring.productivity.hours')}</th>
                <th className="py-2 pr-4">{t('monitoring.productivity.people')}</th>
                <th className="py-2 pr-4">{t('monitoring.productivity.perHour')}</th>
                <th className="py-2 pr-4">{t('monitoring.productivity.perPerson')}</th>
                <th className="py-2 pr-4">{t('monitoring.productivity.growth')}</th>
                <th className="py-2 pr-4">{t('monitoring.productivity.payroll')}</th>
                <th className="py-2 pr-4">{t('monitoring.productivity.share')}</th>
                <th className="py-2">{t('monitoring.productivity.gap')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
              {rows.map((row) => (
                <tr key={row.departmentId} data-testid="account-row">
                  <td className="py-2 pr-4 text-gray-900 dark:text-white">{nameOf(row.departmentId)}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatValue(row.output, '₮')}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatValue(row.hours)}</td>
                  <td className="py-2 pr-4 tabular-nums">{row.people}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatValue(row.perHour, '₮')}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatValue(row.perPerson, '₮')}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatChange(row.perHourGrowth)}</td>
                  <td className="py-2 pr-4 tabular-nums">{row.payrollShare === null ? '-' : `${row.payrollShare}%`}</td>
                  <td className="py-2 pr-4 tabular-nums">{row.shareOfOutput === null ? '-' : `${row.shareOfOutput}%`}</td>
                  <td className="py-2 tabular-nums">{row.small ? t('monitoring.productivity.small') : formatValue(row.gapIndex)}</td>
                </tr>
              ))}
              {organisation && (
                <tr className="font-medium" data-testid="account-total">
                  <td className="py-2 pr-4 text-gray-900 dark:text-white">{t('monitoring.productivity.organisation')}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatValue(organisation.output, '₮')}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatValue(organisation.hours)}</td>
                  <td className="py-2 pr-4 tabular-nums">{organisation.people}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatValue(organisation.perHour, '₮')}</td>
                  <td className="py-2 pr-4 tabular-nums">{formatValue(organisation.perPerson, '₮')}</td>
                  <td colSpan={4} />
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!rows.some((row) => row.output !== null) && <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">{t('monitoring.productivity.empty')}</p>}

        {canType && data.departments.length > 0 && (
          <form onSubmit={save} className="mt-4 grid gap-3 text-sm sm:grid-cols-5">
            <label className="text-gray-700 dark:text-gray-300">
              {t('monitoring.productivity.department')}
              <select required className={field} value={entry.departmentId} onChange={(e) => setEntry({ ...entry, departmentId: e.target.value })}>
                <option value="" />
                {data.departments.map((department) => (
                  <option key={department.id} value={department.id}>{department.name}</option>
                ))}
              </select>
            </label>
            <label className="text-gray-700 dark:text-gray-300">
              {t('monitoring.productivity.outputFor', { month })}
              <input type="number" min={0} step="any" required className={field} value={entry.output} onChange={(e) => setEntry({ ...entry, output: e.target.value })} />
            </label>
            <label className="text-gray-700 dark:text-gray-300">
              {t('monitoring.productivity.payrollOptional')}
              <input type="number" min={0} step="any" className={field} value={entry.payroll} onChange={(e) => setEntry({ ...entry, payroll: e.target.value })} />
            </label>
            <label className="text-gray-700 dark:text-gray-300">
              {t('monitoring.productivity.note')}
              <input maxLength={300} className={field} value={entry.note} onChange={(e) => setEntry({ ...entry, note: e.target.value })} />
            </label>
            <div className="flex items-end">
              <Button type="submit" size="sm">{t('common.save')}</Button>
            </div>
          </form>
        )}
        {message && (
          <p role={message.ok ? 'status' : 'alert'} className={`mt-2 text-sm ${message.ok ? 'text-green-700 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
            {message.text}
          </p>
        )}
      </Card>

      {chart.length > 1 && (
        <Card title={t('monitoring.productivity.trendTitle')}>
          <IndicatorChart rows={chart} unit="₮" height={200} />
        </Card>
      )}

      <Card title={t('monitoring.benchmark.title')} subtitle={t('monitoring.benchmark.hint')}>
        {canSetSector && (
          <label className="text-sm text-gray-700 dark:text-gray-300">
            {t('monitoring.benchmark.sector')}
            <select className={`${field} max-w-xl`} value={data.benchmark.sector ?? ''} onChange={(e) => changeSector(e.target.value)}>
              <option value="">{t('monitoring.benchmark.none')}</option>
              {data.benchmark.sectors.filter((sector) => sector.code !== 'total').map((sector) => (
                <option key={sector.code} value={sector.code}>{`${sector.code} · ${sector.name}`}</option>
              ))}
            </select>
          </label>
        )}
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3" data-testid="benchmark">
          <div>
            <dt className="text-xs text-gray-500">{t('monitoring.benchmark.yours')}</dt>
            <dd className="text-xl font-semibold text-gray-900 dark:text-white">
              {data.benchmark.annualPerPersonMillion === null ? t('monitoring.benchmark.noOutput') : t('monitoring.benchmark.million', { value: data.benchmark.annualPerPersonMillion })}
            </dd>
          </div>
          {comparison && (
            <div>
              <dt className="text-xs text-gray-500">{t('monitoring.benchmark.sectorFigure', { year: comparison.year })}</dt>
              <dd className="text-xl font-semibold text-gray-900 dark:text-white">{t('monitoring.benchmark.million', { value: comparison.value })}</dd>
              <dd className="text-xs text-gray-600 dark:text-gray-400">
                {comparison.forecast ? t('monitoring.benchmark.forecast') : t('monitoring.benchmark.actual')} · {t('monitoring.benchmark.in2035', { value: comparison.in2035 })}
              </dd>
            </div>
          )}
          {comparison?.ratio != null && (
            <div>
              <dt className="text-xs text-gray-500">{t('monitoring.benchmark.ratio')}</dt>
              <dd className="text-xl font-semibold text-gray-900 dark:text-white">{`${comparison.ratio}%`}</dd>
            </div>
          )}
        </dl>
        <p className="mt-3 text-xs text-gray-600 dark:text-gray-400">{t('monitoring.benchmark.source', { source: data.benchmark.source })}</p>
      </Card>
    </div>
  );
};

export default ProductivityPanel;
