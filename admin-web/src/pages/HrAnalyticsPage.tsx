/**
 * /hr-analytics - the organisation's people figures for a month (PLAN_V2 M10): people per level Q1-Q5, positions per
 * grade, KPI achievement by department, the top training needs, people aiming for and ready for promotion, credit
 * use, retention this year and the week's average feeling. Counts and averages only; groups under three show no
 * average. "Download CSV" saves the same figures. For whoever runs others' work (workload:read); the server decides.
 */
import React, { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import { apiErrorMessage } from '../i18n/apiError';
import { HrOverview, hrAnalyticsService } from '../services/hrAnalytics.service';
import { localDay } from '../utils/localDay';

/** One horizontal bar per entry, scaled to the largest. */
const Bars = ({ entries, label }: { entries: Array<[string, number]>; label: string }) => {
  const top = Math.max(1, ...entries.map(([, value]) => value));
  return (
    <ul className="space-y-1 text-sm" aria-label={label}>
      {entries.map(([key, value]) => (
        <li key={key} className="flex items-center gap-2">
          <span className="w-20 shrink-0 text-gray-700 dark:text-gray-300">{key}</span>
          <span className="h-2.5 flex-1 rounded bg-gray-100 dark:bg-gray-800" aria-hidden="true">
            <span className="block h-2.5 rounded bg-indigo-500" style={{ width: `${(value / top) * 100}%` }} />
          </span>
          <span className="w-10 text-right tabular-nums">{value}</span>
        </li>
      ))}
    </ul>
  );
};

const Figure = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div>
    <div className="text-xs text-gray-600 dark:text-gray-400">{label}</div>
    <div className="text-xl font-semibold tabular-nums text-gray-900 dark:text-white">{value}</div>
  </div>
);

const HrAnalyticsPage: React.FC = () => {
  const { t } = useTranslation();
  const [period, setPeriod] = useState(localDay().slice(0, 7));
  const [data, setData] = useState<HrOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // An answer for a month no longer on screen is dropped: it would show under another month's name.
    let current = true;
    setData(null);
    setError(null);
    hrAnalyticsService
      .overview(period)
      .then((overview) => current && setData(overview))
      .catch((failure) => current && setError(apiErrorMessage(failure, t)));
    return () => {
      current = false;
    };
  }, [period, t]);

  const download = async () => {
    try {
      const blob = await hrAnalyticsService.csv(period);
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `hr-analytics-${period}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (failure) {
      setError(apiErrorMessage(failure, t));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('hr.title')}</h1>
          <p className="mt-2 max-w-3xl text-sm text-gray-600 dark:text-gray-400">{t('hr.subtitle')}</p>
        </div>
        <div className="no-print flex flex-wrap items-end gap-3">
          <label className="text-sm text-gray-700 dark:text-gray-300">
            {t('performance.period')}
            <input type="month" className="mt-1 block rounded-md border border-gray-300 px-2 py-1.5 dark:border-gray-600 dark:bg-gray-800" value={period} onChange={(e) => e.target.value && setPeriod(e.target.value)} />
          </label>
          <Button type="button" variant="outline" icon={Download} onClick={download}>{t('hr.download')}</Button>
          {/* The browser's print dialog also saves a PDF; the frame and these buttons stay off the page. */}
          <Button type="button" variant="outline" icon={Printer} onClick={() => window.print()} disabled={!data}>{t('hr.print')}</Button>
        </div>
      </div>
      {error && <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</div>}

      {/* Refused or failed: the message above says so, and nothing is still loading. */}
      <Card loading={!data && !error}>
        {data && (
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6" data-testid="hr-figures">
            <Figure label={t('hr.people')} value={data.people} />
            <Figure label={t('hr.retention')} value={data.retention.rate === null ? '-' : `${data.retention.rate}%`} />
            <Figure label={t('hr.joined')} value={data.retention.joined} />
            <Figure label={t('hr.promotionReady')} value={`${data.promotion.ready} / ${data.promotion.aiming}`} />
            <Figure label={t('hr.credits')} value={`${data.credits.spent} / ${data.credits.earned}`} />
            <Figure label={t('hr.feeling')} value={data.feeling ?? '-'} />
          </div>
        )}
      </Card>

      {data && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title={t('hr.levels')}>
            <Bars label={t('hr.levels')} entries={Object.entries(data.levels).map(([key, value]) => [key === 'none' ? t('hr.notSet') : key, value])} />
          </Card>
          <Card title={t('hr.grades')}>
            <Bars label={t('hr.grades')} entries={Object.entries(data.grades).map(([key, value]) => [key === 'ungraded' ? t('hr.ungraded') : key, value])} />
          </Card>
          <Card title={t('hr.kpiByDepartment')} subtitle={t('hr.smallGroups')}>
            <ul className="space-y-1 text-sm">
              {data.kpiByDepartment.map((row) => (
                <li key={row.name} className="flex justify-between gap-2">
                  <span className="text-gray-800 dark:text-gray-200">{row.name}</span>
                  <span className="tabular-nums">{row.average === null ? t('hr.tooFew', { count: row.people }) : `${row.average}%`}</span>
                </li>
              ))}
              {!data.kpiByDepartment.length && <li className="text-gray-600 dark:text-gray-400">{t('hr.noKpis')}</li>}
            </ul>
          </Card>
          <Card title={t('hr.trainingNeeds')}>
            <Bars label={t('hr.trainingNeeds')} entries={data.trainingNeeds.map((row) => [row.name, row.people])} />
            {!data.trainingNeeds.length && <p className="text-sm text-gray-600 dark:text-gray-400">{t('skills.noGaps')}</p>}
          </Card>
        </div>
      )}
    </div>
  );
};

export default HrAnalyticsPage;
