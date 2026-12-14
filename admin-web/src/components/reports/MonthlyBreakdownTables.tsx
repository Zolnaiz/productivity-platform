/**
 * The month broken down three ways under the monthly report's totals: by
 * person, by department and by site.
 *
 * Split out of pages/MonthlyReportPage, which works the rows out
 * (monthlyReportCsv namePeople, monthlyDepartments, monthlySites) and decides
 * when each table is worth showing; these only lay them out. The same rows go
 * into the report's CSV file, so the screen and the file cannot disagree.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import Card from '../common/Card';
import { scrollArea } from '../common/scrollArea';
import { PersonRow } from './monthlyReportCsv';
import { DepartmentMonth } from './monthlyDepartments';
import { SiteMonth } from './monthlySites';

/** The month, person by person. The totals are for a board paper; this is the conversation a manager actually has. */
export const PeopleMonthTable: React.FC<{ peopleRows: PersonRow[] }> = ({ peopleRows }) => {
  const { t } = useTranslation();

  return (
    <Card title={t('monthlyReport.peopleTitle')} subtitle={t('monthlyReport.peopleSubtitle')}>
      <div className={scrollArea} tabIndex={0}>
        <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700">
          <thead className="text-left text-xs font-medium uppercase text-gray-500">
            <tr>
              <th className="py-2 pr-4">{t('monthlyReport.person')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.personTasks')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.personHours')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.personLogs')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.personGoals')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.personAudits')}</th>
              <th className="py-2">{t('monthlyReport.personAssessments')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {peopleRows.map((row) => (
              <tr key={row.userId} className={row.month ? '' : 'text-gray-500 dark:text-gray-400'}>
                <td className="py-2 pr-4">{row.name}</td>
                <td className="py-2 pr-4 tabular-nums">
                  {row.month
                    ? t('monthlyReport.personTasksValue', {
                        done: row.month.completedTasks,
                        total: row.month.assignedTasks,
                      })
                    : t('monthlyReport.personNothing')}
                </td>
                <td className="py-2 pr-4 tabular-nums">{(row.month?.hours ?? 0).toFixed(1)}</td>
                <td className="py-2 pr-4 tabular-nums">{row.month?.workLogs ?? 0}</td>
                <td className="py-2 pr-4 tabular-nums">
                  {row.month?.completedDailyGoals ?? 0}/{row.month?.dailyGoals ?? 0}
                </td>
                <td className="py-2 pr-4 tabular-nums">{row.month?.auditRuns ?? 0}</td>
                <td className="py-2 tabular-nums">{row.month?.assessments ?? 0}</td>
              </tr>
            ))}
            {!peopleRows.length && (
              <tr>
                <td className="py-3 text-gray-500" colSpan={7}>
                  {t('monthlyReport.peopleEmpty')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
};

/** One row per department, and one for whatever belongs to none, so the columns add up to the people above. */
export const DepartmentMonthTable: React.FC<{ departmentRows: DepartmentMonth[] }> = ({ departmentRows }) => {
  const { t } = useTranslation();

  return (
    <Card
      title={t('monthlyReport.departmentsTitle')}
      subtitle={t('monthlyReport.departmentsSubtitle')}
    >
      <div className={scrollArea} tabIndex={0}>
        <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700">
          <thead className="text-left text-xs font-medium uppercase text-gray-500">
            <tr>
              <th className="py-2 pr-4">{t('monthlyReport.department')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.departmentPeople')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.personTasks')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.personHours')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.departmentZones')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.departmentScore')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.departmentRedTags')}</th>
              <th className="py-2">{t('monthlyReport.departmentAuditsDue')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {departmentRows.map((row) => (
              <tr
                key={row.departmentId || 'unassigned'}
                className={row.departmentId ? '' : 'text-gray-500 dark:text-gray-400'}
              >
                <td className="py-2 pr-4">
                  {row.departmentId ? row.name : t('monthlyReport.departmentUnassigned')}
                </td>
                <td className="py-2 pr-4 tabular-nums">{row.people}</td>
                <td className="py-2 pr-4 tabular-nums">
                  {t('monthlyReport.personTasksValue', {
                    done: row.completedTasks,
                    total: row.assignedTasks,
                  })}
                </td>
                <td className="py-2 pr-4 tabular-nums">{row.hours.toFixed(1)}</td>
                <td className="py-2 pr-4 tabular-nums">{row.zones}</td>
                {/*
                  Never audited reads as never, not as nought: a
                  department of unaudited areas is not the worst one.
                */}
                <td className="py-2 pr-4 tabular-nums">
                  {row.averageAuditScore === undefined
                    ? t('monthlyReport.departmentNoScore')
                    : `${row.averageAuditScore}%`}
                </td>
                <td
                  className={`py-2 pr-4 tabular-nums ${row.openRedTags ? 'text-amber-700 dark:text-amber-400' : ''}`}
                >
                  {row.openRedTags}
                </td>
                <td
                  className={`py-2 tabular-nums ${row.auditsDue ? 'font-medium text-red-600 dark:text-red-400' : ''}`}
                >
                  {row.auditsDue}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
};

/** One row per site, for an organization with more than one. */
export const SiteMonthTable: React.FC<{ siteRows: SiteMonth[] }> = ({ siteRows }) => {
  const { t } = useTranslation();

  return (
    <Card title={t('monthlyReport.sitesTitle')} subtitle={t('monthlyReport.sitesSubtitle')}>
      <div className={scrollArea} tabIndex={0}>
        <table className="min-w-full divide-y divide-gray-200 text-sm dark:divide-gray-700">
          <thead className="text-left text-xs font-medium uppercase text-gray-500">
            <tr>
              <th className="py-2 pr-4">{t('monthlyReport.site')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.siteFloors')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.departmentZones')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.departmentScore')}</th>
              <th className="py-2 pr-4">{t('monthlyReport.departmentRedTags')}</th>
              <th className="py-2">{t('monthlyReport.departmentAuditsDue')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
            {siteRows.map((row) => (
              <tr
                key={row.site || 'unnamed'}
                className={row.site ? '' : 'text-gray-500 dark:text-gray-400'}
              >
                <td className="py-2 pr-4">{row.site || t('monthlyReport.siteUnnamed')}</td>
                <td className="py-2 pr-4 tabular-nums">{row.floors}</td>
                <td className="py-2 pr-4 tabular-nums">{row.zones}</td>
                <td className="py-2 pr-4 tabular-nums">
                  {row.averageAuditScore === undefined
                    ? t('monthlyReport.departmentNoScore')
                    : `${row.averageAuditScore}%`}
                </td>
                <td
                  className={`py-2 pr-4 tabular-nums ${row.openRedTags ? 'text-amber-700 dark:text-amber-400' : ''}`}
                >
                  {row.openRedTags}
                </td>
                <td
                  className={`py-2 tabular-nums ${row.auditsDue ? 'font-medium text-red-600 dark:text-red-400' : ''}`}
                >
                  {row.auditsDue}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
};
