/**
 * Two lines under the month's figures: on-time work and the 5S average, week by week, for the six weeks up to the
 * month's end or today. The points are the weekly table's own rows (operationsService.getWeeklyMeasurements); a week
 * with nothing counted leaves a gap instead of a nought. Every point is also in the table further down the page.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { operationsService } from '../../services/operations.service';
import type { WeekMeasurements } from '../../types/operations.types';
import { AUDIT_PASSING_SCORE } from '../charts/palette';
import { defaultPilotRange } from './weeklyMeasurements';

const WIDTH = 520;
const HEIGHT = 190;
const BOX = { left: 34, right: 44, top: 14, bottom: 26 };

interface LineProps {
  title: string;
  weeks: Array<{ day: string; value: number | null }>;
  /** Drawn dashed across, with its number. */
  standard?: number;
}

const WeekLine: React.FC<LineProps> = ({ title, weeks, standard }) => {
  const { t } = useTranslation();
  const xOf = (index: number) => BOX.left + (index * (WIDTH - BOX.left - BOX.right)) / Math.max(1, weeks.length - 1);
  const yOf = (value: number) => BOX.top + ((100 - value) / 100) * (HEIGHT - BOX.top - BOX.bottom);
  // One stroke per unbroken run of weeks, so the line does not cross a week nobody recorded.
  const path = weeks
    .map(({ value }, index) => (value === null ? '' : `${index && weeks[index - 1].value !== null ? 'L' : 'M'}${xOf(index)},${yOf(value)}`))
    .join('');
  const last = weeks.reduce((found, week, index) => (week.value === null ? found : index), -1);
  const label = (day: string) => day.slice(5).replace('-', '/');

  return (
    <figure className="min-w-0 flex-[1_1_380px] rounded-xl border border-gray-200 bg-white px-[18px] pb-3 pt-4 dark:border-gray-700 dark:bg-gray-800">
      <figcaption className="mb-1.5 text-base font-semibold text-gray-900 dark:text-white">{title}</figcaption>
      {last < 0 ? (
        <p className="py-10 text-center text-sm text-gray-600 dark:text-gray-400">{t('monthHead.noWeeks')}</p>
      ) : (
        <svg
          role="img"
          aria-label={`${title}: ${weeks.map(({ day, value }) => `${label(day)} ${value === null ? '—' : `${value}%`}`).join(', ')}`}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="block h-auto w-full text-blue-600 dark:text-blue-400"
        >
          {[0, 50, 100].map((value) => (
            <g key={value}>
              <line x1={BOX.left} x2={WIDTH - BOX.right} y1={yOf(value)} y2={yOf(value)} className="stroke-gray-200 dark:stroke-gray-700" />
              <text x={BOX.left - 8} y={yOf(value) + 4} textAnchor="end" className="fill-gray-600 text-[12px] dark:fill-gray-400">
                {value}
              </text>
            </g>
          ))}
          {standard !== undefined && (
            <>
              <line x1={BOX.left} x2={WIDTH - BOX.right} y1={yOf(standard)} y2={yOf(standard)} strokeDasharray="5 4" className="stroke-gray-500 dark:stroke-gray-400" />
              <text x={BOX.left + 4} y={yOf(standard) - 5} className="fill-gray-600 text-[12px] dark:fill-gray-400">
                {t('monthHead.standard', { standard })}
              </text>
            </>
          )}
          <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {weeks.map(({ day, value }, index) => (
            <g key={day}>
              <text x={xOf(index)} y={HEIGHT - 6} textAnchor="middle" className="fill-gray-600 text-[12px] dark:fill-gray-400">
                {label(day)}
              </text>
              {value !== null && (
                <circle cx={xOf(index)} cy={yOf(value)} r="4" fill="currentColor" strokeWidth="2" className="stroke-white dark:stroke-gray-800">
                  <title>{`${label(day)}: ${value}%`}</title>
                </circle>
              )}
            </g>
          ))}
          <text x={xOf(last) + 9} y={yOf(weeks[last].value!) + 5} className="fill-gray-900 text-[15px] font-bold dark:fill-white">
            {weeks[last].value}
          </text>
        </svg>
      )}
    </figure>
  );
};

/** `until`: the last day the month's figures count, so a past month shows its own weeks. */
const MonthWeeks: React.FC<{ until: string }> = ({ until }) => {
  const { t } = useTranslation();
  const [weeks, setWeeks] = useState<WeekMeasurements[] | null>(null);

  useEffect(() => {
    let current = true;
    const { from, to } = defaultPilotRange(until);
    operationsService
      .getWeeklyMeasurements(from, to)
      .then((data) => current && setWeeks(data.weeks))
      // The weekly table below asks for the same rows and says why they could not be read.
      .catch(() => current && setWeeks(null));
    return () => {
      current = false;
    };
  }, [until]);

  if (!weeks?.length) return null;
  const line = (key: 'onTimeDelivery' | 'zoneAuditScore') =>
    weeks.map((week) => {
      const value = week.measurements[key].value;
      return { day: week.from, value: value === null ? null : Math.round(value) };
    });

  return (
    <div className="flex flex-wrap gap-[18px]" data-testid="month-weeks">
      <WeekLine title={t('monthHead.onTimeWeeks')} weeks={line('onTimeDelivery')} />
      <WeekLine title={t('monthHead.auditWeeks')} weeks={line('zoneAuditScore')} standard={AUDIT_PASSING_SCORE} />
    </div>
  );
};

export default MonthWeeks;
