/**
 * The report's five figures (monthHead.ts headFigures, outputPerHour), each against the month before. The arrow says
 * which way it moved and the colour whether that is good; a figure nothing was counted for shows a dash. Output per
 * hour stands only for whoever signs off months, who also type the output it is made of (pages/MonitoringPage).
 */
import React from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import type { HeadFigure } from './monthHead';

const box = 'rounded-xl border border-gray-200 bg-white px-[18px] py-4 dark:border-gray-700 dark:bg-gray-800';
const small = 'text-sm text-gray-600 dark:text-gray-400';

const Change: React.FC<{ by: number; better?: boolean; unit?: string }> = ({ by, better, unit = '' }) => {
  const { t } = useTranslation();
  const Arrow = by > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-[15px] font-semibold ${better ? 'text-green-700 dark:text-green-400' : 'text-red-700 dark:text-red-400'}`}>
      <Arrow aria-hidden="true" className="h-4 w-4" />
      <span className="sr-only">{t(by > 0 ? 'monthHead.up' : 'monthHead.down')}</span>
      {Math.abs(by)}
      {unit}
    </span>
  );
};

interface MonthFiguresProps {
  figures: HeadFigure[];
  /** Absent for a reader who may not see the productivity accounts, or when they could not be read. */
  output?: { value: number | null; before: number | null; change?: number };
}

const MonthFigures: React.FC<MonthFiguresProps> = ({ figures, output }) => {
  const { t } = useTranslation();
  const money = (value: number) => `${new Intl.NumberFormat('en-US').format(value)} \u20ae`;

  return (
    <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-3.5" aria-label={t('monthHead.figures')} data-testid="month-figures">
      {figures.map(({ key, unit, value, before, change, better }) => (
        <li key={key} className={box}>
          <p className="text-[15px] font-medium text-gray-900 dark:text-white">{t(`monthHead.${key}`)}</p>
          <p className="mb-0.5 mt-1 flex items-baseline gap-2.5">
            <span className="text-[32px] font-bold leading-tight tabular-nums text-gray-900 dark:text-white">{value === null ? '—' : `${value}${unit}`}</span>
            {change !== undefined && <Change by={change} better={better} />}
          </p>
          <p className={small}>{value === null ? t('monthHead.nothing') : before === null ? t('monthHead.noBefore') : t('monthHead.before', { value: `${before}${unit}` })}</p>
        </li>
      ))}
      {output && (
        <li className={box}>
          <p className="text-[15px] font-medium text-gray-900 dark:text-white">{t('monthHead.output')}</p>
          {output.value === null ? (
            <>
              <p className={`mt-1.5 ${small}`}>{t('monthHead.noOutput')}</p>
              <Link to="/monitoring" className="mt-1 inline-flex min-h-[44px] items-center text-[15px] font-semibold text-blue-700 underline dark:text-blue-300">
                {t('monthHead.enterOutput')}
              </Link>
            </>
          ) : (
            <>
              <p className="mb-0.5 mt-1 flex flex-wrap items-baseline gap-x-2.5">
                <span className="text-[26px] font-bold leading-tight tabular-nums text-gray-900 dark:text-white">{money(output.value)}</span>
                {output.change !== undefined && <Change by={output.change} better={output.change > 0} unit="%" />}
              </p>
              <p className={small}>{output.before === null ? t('monthHead.noBefore') : t('monthHead.before', { value: money(output.before) })}</p>
            </>
          )}
        </li>
      )}
    </ul>
  );
};

export default MonthFigures;
