/**
 * «Нэгжээр»: the month by department, with a total that matches the figures on top (monthHead.ts unitRows). The
 * departments' areas and red tags have a table of their own further down (MonthlyBreakdownTables).
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import Panel from '../common/Panel';
import { scrollArea } from '../common/scrollArea';
import type { UnitRow } from './monthHead';

const MonthUnits: React.FC<{ rows: UnitRow[]; total: UnitRow }> = ({ rows, total }) => {
  const { t } = useTranslation();
  const hours = (value: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 }).format(value).replace(/,/g, '\u00a0');
  const cells = (row: UnitRow) => [
    row.people,
    row.done,
    row.onTime == null ? '—' : `${row.onTime}%`,
    row.late === undefined ? '—' : row.late,
    hours(row.hours),
  ];

  return (
    <Panel id="month-units" title={t('monthHead.units')} data-testid="month-units">
      <div className={`${scrollArea} px-5 pb-3`} tabIndex={0} role="region" aria-labelledby="month-units">
        <table className="w-full text-[15px] text-gray-900 dark:text-white">
          <thead>
            <tr className="border-b border-gray-200 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-400">
              <th scope="col" className="py-2 pr-3 text-left font-semibold">{t('monthHead.unit')}</th>
              {['people', 'done', 'onTimeShare', 'lateShort', 'hours'].map((key) => (
                <th key={key} scope="col" className="px-3 py-2 text-right font-semibold">{t(`monthHead.${key}`)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id || 'none'} className="border-b border-gray-200 dark:border-gray-700">
                <th scope="row" className="py-2.5 pr-3 text-left font-medium">{row.name ?? t('monthlyReport.departmentUnassigned')}</th>
                {cells(row).map((cell, index) => (
                  <td key={index} className="px-3 py-2.5 text-right tabular-nums">{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold">
              <th scope="row" className="py-2.5 pr-3 text-left">{t('monthHead.total')}</th>
              {cells(total).map((cell, index) => (
                <td key={index} className="px-3 py-2.5 text-right tabular-nums">{cell}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </Panel>
  );
};

export default MonthUnits;
