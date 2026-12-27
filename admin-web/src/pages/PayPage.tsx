/**
 * /pay - the pay structure (PLAN_V2 M9). HR and authorised management (org:update) see and set every band - minimum,
 * midpoint, maximum and the parts of pay - for levels Q1-Q5 and grades G1-G5; anybody else sees only the bands that
 * apply to them. The page says plainly that these are the organisation's own reference figures (not market pay, no
 * payroll), and that every look at them is recorded. Rules on the server: backend operations/pay.ts.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import { useAuth } from '../contexts/AuthContext';
import { apiErrorMessage } from '../i18n/apiError';
import { PayBand, payService } from '../services/pay.service';

const KEYS: Array<{ kind: 'q' | 'grade'; key: string }> = [
  ...['Q1', 'Q2', 'Q3', 'Q4', 'Q5'].map((key) => ({ kind: 'q' as const, key })),
  ...['G1', 'G2', 'G3', 'G4', 'G5'].map((key) => ({ kind: 'grade' as const, key })),
];
const PARTS = ['base', 'performance', 'skill', 'responsibility', 'project', 'other'] as const;
const money = (value: number | undefined, currency: string) =>
  value === undefined ? '-' : `${new Intl.NumberFormat('en-US').format(value)} ${currency}`;

const PayPage: React.FC = () => {
  const { t } = useTranslation();
  const { hasPermission } = useAuth();
  const isHr = hasPermission('org:update');
  const [currency, setCurrency] = useState('MNT');
  const [bands, setBands] = useState<PayBand[] | null>(null);
  const [mine, setMine] = useState<{ qLevel: number | null; gradeBand: string | null; bands: PayBand[] } | null>(null);
  const [editing, setEditing] = useState<PayBand | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    payService.mine().then((loaded) => { setMine(loaded); setCurrency(loaded.currency); }).catch((failure) => setError(apiErrorMessage(failure, t)));
    if (isHr) payService.all().then((loaded) => { setBands(loaded.bands); setCurrency(loaded.currency); }).catch((failure) => setError(apiErrorMessage(failure, t)));
  }, [isHr, t]);

  const save = async () => {
    if (!editing) return;
    setError(null);
    try {
      const saved = await payService.setBand(editing);
      setBands(saved.bands);
      setEditing(null);
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    }
  };

  const row = (band: PayBand) => (
    <tr key={`${band.kind}-${band.key}`} className="border-b border-gray-100 dark:border-gray-800">
      <td className="px-2 py-1.5 font-medium">{band.key}</td>
      <td className="px-2 py-1.5 tabular-nums">{money(band.min, currency)}</td>
      <td className="px-2 py-1.5 tabular-nums">{money(band.mid, currency)}</td>
      <td className="px-2 py-1.5 tabular-nums">{money(band.max, currency)}</td>
      <td className="px-2 py-1.5 text-xs text-gray-700 dark:text-gray-300">
        {PARTS.filter((part) => band.components[part] !== undefined).map((part) => `${t(`pay.parts.${part}`)} ${money(band.components[part], currency)}`).join(' · ') || '-'}
      </td>
    </tr>
  );

  const table = (rows: PayBand[]) => (
    <div className="overflow-x-auto">
      <table className="min-w-full text-left text-sm">
        <thead className="text-xs uppercase text-gray-600 dark:text-gray-400">
          <tr>{(['band', 'min', 'mid', 'max', 'parts'] as const).map((key) => <th key={key} className="px-2 py-1 font-medium">{t(`pay.columns.${key}`)}</th>)}</tr>
        </thead>
        <tbody>{rows.map(row)}</tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('pay.title')}</h1>
        <p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-gray-400">{t('pay.subtitle')}</p>
      </div>
      <p role="note" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">
        {t('pay.notice')}
      </p>
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</div>}

      <Card title={t('pay.mine')} loading={!mine && !error}>
        {mine && (
          <>
            <p className="mb-2 text-sm text-gray-700 dark:text-gray-300">
              {t('pay.mineFor', { level: mine.qLevel ? `Q${mine.qLevel}` : '-', grade: mine.gradeBand ?? '-' })}
            </p>
            {mine.bands.length ? table(mine.bands) : <p className="text-sm text-gray-600 dark:text-gray-400">{t('pay.noneForMe')}</p>}
          </>
        )}
      </Card>

      {isHr && (
        <Card title={t('pay.all')} loading={!bands && !error}>
          {bands && table(bands)}
          <div className="mt-4 space-y-2">
            <label className="block text-sm text-gray-700 dark:text-gray-300">
              {t('pay.editBand')}
              <select
                className="mt-1 block rounded-md border border-gray-300 px-2 py-2 dark:border-gray-600 dark:bg-gray-800"
                value={editing ? `${editing.kind}:${editing.key}` : ''}
                onChange={(event) => {
                  const [kind, key] = event.target.value.split(':') as ['q' | 'grade', string];
                  if (!key) return setEditing(null);
                  setEditing(bands?.find((b) => b.kind === kind && b.key === key) ?? { kind, key, min: 0, mid: 0, max: 0, components: {} });
                }}
              >
                <option value="">{t('pay.chooseBand')}</option>
                {KEYS.map(({ kind, key }) => <option key={key} value={`${kind}:${key}`}>{key}</option>)}
              </select>
            </label>
            {editing && (
              <div className="grid gap-2 sm:grid-cols-3">
                {(['min', 'mid', 'max'] as const).map((field) => (
                  <label key={field} className="text-sm text-gray-700 dark:text-gray-300">
                    {t(`pay.columns.${field}`)}
                    <input type="number" min={0} className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800" value={editing[field]} onChange={(e) => setEditing({ ...editing, [field]: Number(e.target.value) })} />
                  </label>
                ))}
                {PARTS.map((part) => (
                  <label key={part} className="text-sm text-gray-700 dark:text-gray-300">
                    {t(`pay.parts.${part}`)}
                    <input
                      type="number"
                      min={0}
                      className="mt-1 block w-full rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800"
                      value={editing.components[part] ?? ''}
                      onChange={(e) => setEditing({ ...editing, components: { ...editing.components, [part]: e.target.value === '' ? undefined : Number(e.target.value) } })}
                    />
                  </label>
                ))}
                <div className="flex items-end"><Button type="button" onClick={save}>{t('common.save')}</Button></div>
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
};

export default PayPage;
