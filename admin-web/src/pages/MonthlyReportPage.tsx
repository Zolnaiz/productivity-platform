/**
 * /reports - the monthly report: K1-K6, weekly measurements, history, written summary and month close.
 */
import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import Button from '../components/common/Button';
import Card from '../components/common/Card';
import Input from '../components/common/Input';
import { operationsService } from '../services/operations.service';
import { peopleService } from '../services/people.service';
import { fiveSLayoutService } from '../services/fiveSLayout.service';
import { summariseDepartments } from '../components/reports/monthlyDepartments';
import { summariseSites } from '../components/reports/monthlySites';
import { OperationsMonthlyReport } from '../types/operations.types';
import { apiErrorMessage } from '../i18n/apiError';
import { Department, TeamUser, memberName } from '../types/people.types';
import { FiveSLayoutPlan } from '../types/fiveS.types';
import { localDay, localMonth } from '../utils/localDay';
import { scrollArea } from '../components/common/scrollArea';
import MonthSummaryCard from '../components/reports/MonthSummaryCard';
import MonthlyMeasurementsCard from '../components/reports/MonthlyMeasurementsCard';
import WeeklyMeasurementsCard from '../components/reports/WeeklyMeasurementsCard';
import ReportPrepCard from '../components/reports/ReportPrepCard';
import RoomDensityCard from '../components/reports/RoomDensityCard';
import MonthHistoryCard from '../components/reports/MonthHistoryCard';
import Modal from '../components/common/Modal';
import Textarea from '../components/common/Textarea';
import { measurementCsvRows } from '../components/reports/monthlyMeasurements';

const formatMnt = (value: number) =>
  new Intl.NumberFormat('mn-MN', {
    style: 'currency',
    currency: 'MNT',
    maximumFractionDigits: 0,
  }).format(value);

const currentMonth = () => localMonth();

/**
 * The month named in the address, so a link from the half-year report or the
 * archive opens that month rather than this one.
 */
const monthFromAddress = () => {
  const asked = new URLSearchParams(window.location.search).get('month');

  return asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : null;
};

const MonthlyReportPage: React.FC = () => {
  const { t } = useTranslation();
  const [selectedMonth, setSelectedMonth] = useState(() => monthFromAddress() ?? currentMonth());
  const [report, setReport] = useState<OperationsMonthlyReport | null>(null);
  /**
   * The people the report is about.
   *
   * Fetched separately because the report knows ids and this knows names, and
   * because somebody with nothing recorded is worth a line of their own —
   * which can only be written by a page that knows who was there.
   */
  const [members, setMembers] = useState<TeamUser[]>([]);
  /**
   * What the per-department rows are built from.
   *
   * Loaded here rather than asked of the server because the two halves of a
   * department — its people and its areas — already arrive from two places,
   * and adding them up is a rule rather than a query.
   */
  const [departments, setDepartments] = useState<Department[]>([]);
  const [plans, setPlans] = useState<FiveSLayoutPlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /*
    What the reader may do to the month. Asked of the server rather than
    guessed from the role, so the buttons shown and the requests accepted come
    from the same table.
  */
  const [permissions, setPermissions] = useState<string[]>([]);
  const [changingClose, setChangingClose] = useState(false);
  // The reason asked for before a closed month is opened again; null while nobody is asking.
  const [reopenReason, setReopenReason] = useState<string | null>(null);
  const may = (permission: string) => permissions.includes('*') || permissions.includes(permission);

  useEffect(() => {
    let active = true;

    const loadReport = async () => {
      setLoading(true);
      setError(null);

      try {
        const reportData = await operationsService.getMonthlyReport(selectedMonth);
        if (active) setReport(reportData);
      } catch {
        if (active) setError(t('monthlyReport.loadFailed'));
      } finally {
        if (active) setLoading(false);
      }
    };

    loadReport();

    return () => {
      active = false;
    };
  }, [selectedMonth]);

  /*
    Names are loaded on their own, and their failure is not the report's.
    Loading both together meant a hiccup fetching the staff list blanked the
    whole month; the ids are in the report either way, and a row with an id on
    it still says what somebody did.
  */
  useEffect(() => {
    let active = true;

    Promise.resolve()
      .then(() => peopleService.getMembers())
      .then((memberData) => {
        if (active) setMembers(memberData ?? []);
      })
      .catch(() => undefined);

    Promise.resolve()
      .then(() => peopleService.getOwnPermissions())
      .then((access) => {
        if (active) setPermissions(access?.permissions ?? []);
      })
      .catch(() => undefined);

    // Same rule as the names: the department rollup is worth having when it
    // can be built, and its absence must not blank the month.
    Promise.all([peopleService.getDepartments(), fiveSLayoutService.getPlans()])
      .then(([departmentData, planData]) => {
        if (!active) return;
        setDepartments(departmentData ?? []);
        setPlans(planData ?? []);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, []);

  const improvementActions = report
    ? report.assessmentResponses.filter((response) => response.score < 85).length
    : 0;
  const pendingExpenses = report ? report.expenses.filter((expense) => expense.status === 'submitted') : [];
  const dailyGoals = report?.dailyGoals ?? [];
  const completedDailyGoals = dailyGoals.filter((goal) => goal.completed);

  // One source for both the on-screen summary and the copyable text, so the
  // two can never drift apart.
  const summaryLines = report
    ? [
        {
          label: t('monthlyReport.labels.delivery'),
          text: t('monthlyReport.lines.delivery', {
            period: report.period,
            projects: report.totals.projects,
            tasks: report.totals.tasks,
            completion: report.kpis.completionRate,
          }),
        },
        {
          label: t('monthlyReport.labels.dailyGoals'),
          text: t('monthlyReport.lines.dailyGoals', {
            completed: report.totals.completedDailyGoals,
            total: report.totals.dailyGoals,
            rate: report.kpis.dailyGoalCompletionRate,
          }),
        },
        {
          label: t('monthlyReport.labels.trackedWork'),
          text: t('monthlyReport.lines.trackedWork', {
            hours: report.totals.totalHours,
            logs: report.totals.workLogs,
          }),
        },
        {
          label: t('monthlyReport.labels.quality'),
          text: t('monthlyReport.lines.quality', {
            audits: report.totals.auditRuns,
            responses: report.totals.assessmentResponses,
            score: report.kpis.averageAssessmentScore,
          }),
        },
        {
          label: t('monthlyReport.labels.finance'),
          text: t('monthlyReport.lines.finance', {
            approved: formatMnt(report.totals.approvedExpenseTotal),
            pending: formatMnt(report.totals.pendingExpenseTotal),
          }),
        },
        {
          label: t('monthlyReport.labels.needsAttention'),
          text: t('monthlyReport.lines.needsAttention', { count: improvementActions }),
        },
      ]
    : [];

  /**
   * One row per person: what they did, and a name to put on it.
   *
   * People with nothing recorded appear at the bottom with zeros rather than
   * being left out. A month in which somebody logged nothing is a fact about
   * the month — sometimes it means they were on leave, sometimes it means the
   * recording is not happening — and dropping them hides both.
   */
  const peopleRows = (() => {
    const recorded = report?.people ?? [];
    const byId = new Map(recorded.map((person) => [person.userId, person]));
    const named = members.map((member) => ({
      userId: member.id,
      name: memberName(member),
      month: byId.get(member.id),
    }));
    // Somebody in the records who is no longer on the list still worked.
    const departed = recorded
      .filter((person) => !members.some((member) => member.id === person.userId))
      .map((person) => ({ userId: person.userId, name: person.userId, month: person }));

    return [...named, ...departed].sort((a, b) => {
      const weight = (row: (typeof named)[number]) =>
        (row.month?.completedTasks ?? 0) + (row.month?.hours ?? 0);

      return weight(b) - weight(a);
    });
  })();

  /*
    The month by department. The table above answers "how is Sara doing" and
    the room register answers "how is room 2 doing"; this is the question a
    plant manager actually asks, and nothing could answer it.
  */
  const departmentRows = summariseDepartments({
    departments,
    members,
    people: report?.people ?? [],
    plans,
  });

  /*
    And by building. A department crosses buildings; a building does not move,
    and everything above the plans was a flat list — so a plant with two of
    them read as one, and a site whose programme had quietly stopped was
    averaged away by a site where it had not.
  */
  const siteRows = summariseSites(plans);

  const executiveSummary = report
    ? summaryLines.map((line) => `${line.label}: ${line.text}`).join('\n')
    : t('common.loading');

  const exportCsv = () => {
    if (!report) return;
    // In the language of whoever exports it, like the page it comes from.
    const c = (key: string, options?: Record<string, unknown>) => t(`reportCsv.${key}`, options);

    const rows = [
      [c('metric'), c('value')],
      [c('period'), report.period],
      // A copy that does not say whether it can still change is one nobody
      // can compare with another.
      [c('status'), report.closed ? c('closedOn', { date: String(report.closed.at).slice(0, 10) }) : c('open')],
      [c('projects'), report.totals.projects],
      [c('tasks'), report.totals.tasks],
      [c('completedTasks'), report.totals.completedTasks],
      [c('taskCompletionRate'), `${report.kpis.completionRate}%`],
      [c('dailyGoals'), report.totals.dailyGoals],
      [c('completedDailyGoals'), report.totals.completedDailyGoals],
      [c('dailyGoalCompletionRate'), `${report.kpis.dailyGoalCompletionRate}%`],
      [c('trackedHours'), report.totals.totalHours],
      [c('workLogs'), report.totals.workLogs],
      [c('auditRuns'), report.totals.auditRuns],
      [c('assessmentResponses'), report.totals.assessmentResponses],
      [c('averageAssessmentScore'), `${report.kpis.averageAssessmentScore}%`],
      [c('approvedExpenses'), report.totals.approvedExpenseTotal],
      [c('pendingExpenses'), report.totals.pendingExpenseTotal],
      [c('improvementActions'), improvementActions],
      [c('averageProjectProgress'), `${report.kpis.averageProjectProgress}%`],
      [],
      ...measurementCsvRows(report.measurements, t),
      [],
      // The per-person rows go in the same file: a monthly report that has to
      // be read on screen and re-typed to be shared is not a report.
      ['person', 'tasksDone', 'tasksAssigned', 'hours', 'workLogs', 'dailyGoalsDone', 'dailyGoals', 'audits', 'assessments'].map(
        (key) => c(key),
      ),
      ...peopleRows.map((row) => [
        row.name,
        row.month?.completedTasks ?? 0,
        row.month?.assignedTasks ?? 0,
        (row.month?.hours ?? 0).toFixed(1),
        row.month?.workLogs ?? 0,
        row.month?.completedDailyGoals ?? 0,
        row.month?.dailyGoals ?? 0,
        row.month?.auditRuns ?? 0,
        row.month?.assessments ?? 0,
      ]),
      [],
      // And the same month along the other axis. A department outlasts the
      // people in it, so this is the half of the report that can be compared
      // with last year's.
      ['department', 'people', 'tasksDone', 'hours', 'audits', 'fiveSAreas', 'averageFiveSScore', 'openRedTags', 'auditsDue'].map(
        (key) => c(key),
      ),
      ...departmentRows.map((row) => [
        row.departmentId ? row.name : c('unassigned'),
        row.people,
        row.completedTasks,
        row.hours.toFixed(1),
        row.auditRuns,
        row.zones,
        row.averageAuditScore === undefined ? '' : `${row.averageAuditScore}%`,
        row.openRedTags,
        row.auditsDue,
      ]),
      [],
      // And by building, which is the axis a plant with more than one of them
      // is actually run along.
      ['site', 'floors', 'fiveSAreas', 'averageFiveSScore', 'openRedTags', 'auditsDue'].map((key) => c(key)),
      ...siteRows.map((row) => [
        row.site || c('noSite'),
        row.floors,
        row.zones,
        row.averageAuditScore === undefined ? '' : `${row.averageAuditScore}%`,
        row.openRedTags,
        row.auditsDue,
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `monthly-productivity-report-${report.period}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  /** Closes or reopens the month shown, and shows the report that comes back. */
  const changeClose = async (action: 'close' | 'reopen') => {
    setChangingClose(true);
    setError(null);

    try {
      const next =
        action === 'close'
          ? await operationsService.closeMonth(selectedMonth)
          : await operationsService.reopenMonth(selectedMonth, (reopenReason ?? '').trim());
      setReopenReason(null);
      setReport(next);
    } catch (closeError) {
      setError(apiErrorMessage(closeError, t));
    } finally {
      setChangingClose(false);
    }
  };

  const monthEnded = selectedMonth < currentMonth();
  const closedByName = (() => {
    const by = report?.closed?.by;
    if (!by) return null;
    const member = members.find((candidate) => candidate.id === by);

    return member ? memberName(member) : by;
  })();
  // Year first: the browser's own format put American dates in a Mongolian
  // sentence, and a date read the wrong way round is a different day.
  const closedOn = report?.closed ? localDay(new Date(report.closed.at)) : '';

  const copySummary = async () => {
    await navigator.clipboard.writeText(executiveSummary);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">{t('monthlyReport.title')}</h1>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{t('monthlyReport.subtitle')}</p>
        </div>
        <div className="no-print flex flex-wrap items-center gap-3">
          <Input
            type="month"
            value={selectedMonth}
            onChange={(event) => setSelectedMonth(event.target.value || currentMonth())}
            aria-label={t('monthlyReport.reportMonth')}
          />
          <Button type="button" onClick={exportCsv} disabled={loading || !report}>
            {t('monthlyReport.exportCsv')}
          </Button>
          <Button variant="outline" type="button" onClick={copySummary} disabled={loading || !report}>
            {t('monthlyReport.copySummary')}
          </Button>
          <Button variant="outline" type="button" onClick={() => window.print()} disabled={loading || !report}>
            {t('monthlyReport.print')}
          </Button>
        </div>
      </div>

      {/*
        Whether the figures below can still move. A reader comparing this
        month's report with the copy they were sent last week needs to know
        which of the two is the one that stays.
      */}
      {report && !loading && (
        <div
          data-testid="month-close-status"
          data-closed={report.closed ? 'true' : 'false'}
          className={`flex flex-col gap-3 rounded-lg border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
            report.closed
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200'
              : 'border-gray-200 bg-gray-50 text-gray-700 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-300'
          }`}
        >
          <span>
            {report.closed
              ? closedByName
                ? t('monthlyReport.statusClosed', { date: closedOn, name: closedByName })
                : t('monthlyReport.statusClosedAutomatically', { date: closedOn })
              : monthEnded
                ? t('monthlyReport.statusOpen')
                : t('monthlyReport.statusRunning')}
          </span>
          {report.closed
            ? may('reports:reopen') && (
                <Button variant="outline" type="button" onClick={() => setReopenReason('')} disabled={changingClose}>
                  {t('monthlyReport.reopenMonth')}
                </Button>
              )
            : monthEnded &&
              may('reports:close') && (
                <Button type="button" onClick={() => changeClose('close')} disabled={changingClose}>
                  {t('monthlyReport.closeMonth')}
                </Button>
              )}
        </div>
      )}

      <Modal
        isOpen={reopenReason !== null}
        onClose={() => setReopenReason(null)}
        title={t('monthlyReport.reopenTitle', { month: selectedMonth })}
        footer={
          <div className="flex justify-end gap-3">
            <Button variant="outline" type="button" onClick={() => setReopenReason(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              onClick={() => changeClose('reopen')}
              disabled={changingClose || (reopenReason ?? '').trim().length < 3}
            >
              {t('monthlyReport.reopenMonth')}
            </Button>
          </div>
        }
      >
        <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">{t('monthlyReport.reopenExplain')}</p>
        <Textarea
          label={t('monthlyReport.reopenReason')}
          value={reopenReason ?? ''}
          onChange={(event) => setReopenReason(event.target.value)}
          maxLength={500}
          rows={3}
          required
        />
      </Modal>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {error}
        </div>
      )}

      {loading && (
        <Card loading>
          <div />
        </Card>
      )}

      {!loading && !report && !error && <Card>{t('monthlyReport.noData')}</Card>}

      {report && (
        <>
          <MonthSummaryCard month={selectedMonth} canWrite={may('reports:close')} />

          <MonthlyMeasurementsCard
            measurements={report.measurements}
            nameOf={(userId) => {
              const member = members.find((candidate) => candidate.id === userId);
              return member ? memberName(member) : userId;
            }}
          />

          <WeeklyMeasurementsCard />

          {/* K5: the time this report took, by hand before the pilot and with the system during it. */}
          <ReportPrepCard month={selectedMonth} canRecord={may('reports:close')} />

          <MonthHistoryCard
            month={selectedMonth}
            refreshKey={report.closed ? String(report.closed.at) : 'open'}
            nameOf={(userId) => {
              if (!userId) return null;
              const member = members.find((candidate) => candidate.id === userId);
              return member ? memberName(member) : userId;
            }}
          />

          <Card title={t('monthlyReport.executiveSummary')} subtitle={t('monthlyReport.reportingPeriod', { period: report.period })}>
            <dl className="divide-y divide-gray-200 dark:divide-gray-700">
              {summaryLines.map((line) => (
                <div key={line.label} className="grid gap-1 py-3 first:pt-0 last:pb-0 sm:grid-cols-[160px_1fr] sm:gap-4">
                  <dt className="text-sm font-medium text-gray-500 dark:text-gray-400">{line.label}</dt>
                  <dd className="text-sm leading-6 text-gray-800 dark:text-gray-200">{line.text}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-8">
            <Card>
              <div className="text-sm text-gray-500">{t('monthlyReport.cardProjects')}</div>
              <div className="mt-2 text-3xl font-semibold">{report.totals.projects}</div>
            </Card>
            <Card>
              <div className="text-sm text-gray-500">{t('monthlyReport.cardCompletion')}</div>
              <div className="mt-2 text-3xl font-semibold">{report.kpis.completionRate}%</div>
            </Card>
            <Card>
              <div className="text-sm text-gray-500">{t('monthlyReport.cardHours')}</div>
              <div className="mt-2 text-3xl font-semibold">{report.totals.totalHours}</div>
            </Card>
            <Card>
              <div className="text-sm text-gray-500">{t('monthlyReport.cardWorkLogs')}</div>
              <div className="mt-2 text-3xl font-semibold">{report.totals.workLogs}</div>
            </Card>
            <Card>
              <div className="text-sm text-gray-500">{t('monthlyReport.cardGoals')}</div>
              <div className="mt-2 text-3xl font-semibold">{report.kpis.dailyGoalCompletionRate}%</div>
            </Card>
            <Card>
              <div className="text-sm text-gray-500">{t('monthlyReport.cardAudits')}</div>
              <div className="mt-2 text-3xl font-semibold">{report.totals.auditRuns}</div>
            </Card>
            <Card>
              <div className="text-sm text-gray-500">{t('monthlyReport.cardAssessment')}</div>
              <div className="mt-2 text-3xl font-semibold">{report.kpis.averageAssessmentScore}%</div>
            </Card>
            <Card>
              <div className="text-sm text-gray-500">{t('monthlyReport.cardApprovedCost')}</div>
              <div className="mt-2 text-xl font-semibold">{formatMnt(report.totals.approvedExpenseTotal)}</div>
            </Card>
          </div>

          {/*
            The month, person by person. The totals above are for a board
            paper; this is the conversation a manager actually has.
          */}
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

          {Boolean(departmentRows.length) && (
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
          )}

          {siteRows.length > 1 && (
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
          )}

          {/* 5S per room and per m² of its floor (P3-26): hidden until zones carry their room. */}
          <RoomDensityCard />

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title={t('monthlyReport.completedTasks')}>
              <div className="space-y-3">
                {report.completedTasks.length === 0 && <p className="text-sm text-gray-500">{t('monthlyReport.emptyCompletedTasks')}</p>}
                {report.completedTasks.map((task) => (
                  <div key={task.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                    <div className="font-medium text-gray-900 dark:text-white">{task.title}</div>
                    <div className="mt-1 text-sm text-gray-500">{t('monthlyReport.actualHours', { hours: task.actualHours || 0 })}</div>
                  </div>
                ))}
              </div>
            </Card>

            <Card title={t('monthlyReport.workLogHighlights')}>
              <div className="space-y-3">
                {report.workLogs.length === 0 && <p className="text-sm text-gray-500">{t('monthlyReport.emptyWorkLogs')}</p>}
                {report.workLogs.map((log) => (
                  <div key={log.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-gray-900 dark:text-white">{log.logDate}</span>
                      <span className="text-gray-500">{log.hours}h</span>
                    </div>
                    <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">{log.summary}</p>
                  </div>
                ))}
              </div>
            </Card>

            <Card title={t('monthlyReport.timeEntries')}>
              <div className="space-y-3">
                {report.timeEntries.length === 0 && <p className="text-sm text-gray-500">{t('monthlyReport.emptyTimeEntries')}</p>}
                {report.timeEntries.map((entry) => (
                  <div key={entry.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-gray-900 dark:text-white">{entry.workDate}</span>
                      <span className="text-blue-600">{entry.hours}h</span>
                    </div>
                    {entry.note && <p className="mt-2 text-sm text-gray-500">{entry.note}</p>}
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card title={t('monthlyReport.cardGoals')}>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {dailyGoals.length === 0 && <p className="text-sm text-gray-500">{t('monthlyReport.emptyGoals')}</p>}
              {dailyGoals.map((goal) => (
                <div key={goal.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className={goal.completed ? 'font-medium text-gray-500 line-through' : 'font-medium text-gray-900 dark:text-white'}>
                        {goal.title}
                      </div>
                      <div className="mt-1 text-sm text-gray-500">{goal.date}</div>
                    </div>
                    <span
                      className={`w-fit rounded-full px-2 py-0.5 text-xs ${
                        goal.completed ? 'bg-green-50 text-green-700' : 'bg-yellow-50 text-yellow-700'
                      }`}
                    >
                      {goal.completed ? t('reportCsv.done') : t('reportCsv.open')}
                    </span>
                  </div>
                </div>
              ))}
            </div>
            {dailyGoals.length > 0 && (
              <p className="mt-3 text-sm text-gray-500">
                {t('monthlyReport.dailyGoalsCompleted', { done: completedDailyGoals.length, total: dailyGoals.length })}
              </p>
            )}
          </Card>

          <div className="grid gap-6 lg:grid-cols-3">
            <Card title={t('monthlyReport.assessmentResponses')}>
              <div className="space-y-3">
                {report.assessmentResponses.length === 0 && (
                  <p className="text-sm text-gray-500">{t('monthlyReport.emptyAssessments')}</p>
                )}
                {report.assessmentResponses.map((response) => (
                  <div key={response.id} className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-gray-900 dark:text-white">{response.respondent}</span>
                      <span className={response.score < 85 ? 'text-yellow-700' : 'text-green-700'}>
                        {response.score}%
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-gray-500">
                      {response.department} - {t(`actions.status.${response.status}`, { defaultValue: response.status })}
                    </p>
                  </div>
                ))}
              </div>
            </Card>

            <Card title={t('monthlyReport.expenseSummary')}>
              <div className="space-y-3">
                <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                  <div className="text-sm text-gray-500">{t('monthlyReport.approved')}</div>
                  <div className="mt-1 text-xl font-semibold text-green-700">
                    {formatMnt(report.totals.approvedExpenseTotal)}
                  </div>
                </div>
                <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                  <div className="text-sm text-gray-500">{t('monthlyReport.pendingApproval')}</div>
                  <div className="mt-1 text-xl font-semibold text-yellow-700">
                    {formatMnt(report.totals.pendingExpenseTotal)}
                  </div>
                </div>
                {report.expenses.map((expense) => (
                  <div key={expense.id} className="rounded-lg border border-gray-200 p-3 text-sm dark:border-gray-700">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-gray-900 dark:text-white">{expense.title}</span>
                      <span>{formatMnt(expense.amount)}</span>
                    </div>
                    <div className="mt-1 text-xs text-gray-500">{t(`actions.status.${expense.status}`, { defaultValue: expense.status })}</div>
                  </div>
                ))}
              </div>
            </Card>

            <Card title={t('monthlyReport.managementActions')}>
              <div className="space-y-3 text-sm">
                <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                  <div className="font-medium text-gray-900 dark:text-white">{t('monthlyReport.improvementActions')}</div>
                  <div className="mt-1 text-2xl font-semibold text-blue-600">{improvementActions}</div>
                  <p className="mt-1 text-gray-500">{t('monthlyReport.improvementHint')}</p>
                </div>
                <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-700">
                  <div className="font-medium text-gray-900 dark:text-white">{t('monthlyReport.pendingApprovals')}</div>
                  <div className="mt-1 text-2xl font-semibold text-yellow-700">{pendingExpenses.length}</div>
                  <p className="mt-1 text-gray-500">Submitted expenses waiting for owner/admin decision.</p>
                </div>
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

export default MonthlyReportPage;
