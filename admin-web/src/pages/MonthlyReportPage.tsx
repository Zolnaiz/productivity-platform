/**
 * /reports - the monthly report. On top what a manager reads first: five figures against the month before, what to look
 * at, the written conclusion, two weekly lines and the month by department (components/reports/monthHead.ts). Below
 * them the full record: K1-K6 with their counts, the weekly table, history and every breakdown.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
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
import MonthSummaryCard from '../components/reports/MonthSummaryCard';
import MonthlyMeasurementsCard from '../components/reports/MonthlyMeasurementsCard';
import WeeklyMeasurementsCard from '../components/reports/WeeklyMeasurementsCard';
import ReportPrepCard from '../components/reports/ReportPrepCard';
import RoomDensityCard from '../components/reports/RoomDensityCard';
import { DepartmentMonthTable, PeopleMonthTable, SiteMonthTable } from '../components/reports/MonthlyBreakdownTables';
import MonthHistoryCard from '../components/reports/MonthHistoryCard';
import MonthFigures from '../components/reports/MonthFigures';
import MonthUnits from '../components/reports/MonthUnits';
import MonthWatch from '../components/reports/MonthWatch';
import MonthWeeks from '../components/reports/MonthWeeks';
import { headFigures, monthBefore, monthFrom, outputPerHour, unitRows, watchItems } from '../components/reports/monthHead';
import { useAreas } from '../components/fives/useAreas';
import { monitoringService, Productivity } from '../services/monitoring.service';
import Modal from '../components/common/Modal';
import Textarea from '../components/common/Textarea';
import { monthlyReportCsvRows, namePeople } from '../components/reports/monthlyReportCsv';
import { downloadCsv } from '../utils/csvFile';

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
  /** The month on screen now, for an answer that comes back after another was chosen (changeClose). */
  const shownMonth = useRef(selectedMonth);
  shownMonth.current = selectedMonth;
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
  /** The month before, for what has changed; the report stands without it. */
  const [previous, setPrevious] = useState<OperationsMonthlyReport | null>(null);
  /** Undefined until read, and for a reader who may not see the productivity accounts. */
  const [productivity, setProductivity] = useState<Productivity | null | undefined>();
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
  // What the last "copy summary" did, said beside the button.
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const may = (permission: string) => permissions.includes('*') || permissions.includes(permission);

  useEffect(() => {
    let active = true;

    const loadReport = async () => {
      setLoading(true);
      setError(null);
      // The month before stays on screen under no other month's name: its close button would close the one chosen.
      setReport(null);
      setReopenReason(null);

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

  useEffect(() => {
    let active = true;
    setPrevious(null);
    operationsService
      .getMonthlyReport(monthBefore(selectedMonth))
      .then((value) => active && setPrevious(value ?? null))
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [selectedMonth]);

  // The same people who close a month type its output, and nobody else is shown it (backend me.controller.ts).
  const seesOutput = may('reports:close');
  useEffect(() => {
    if (!seesOutput) return;
    monitoringService.productivity().then(setProductivity).catch(() => undefined);
  }, [seesOutput]);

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

  // One row per person, with nobody left out (components/reports/monthlyReportCsv).
  const peopleRows = namePeople(report?.people ?? [], members);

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
    const rows = monthlyReportCsvRows(
      { report, people: peopleRows, departments: departmentRows, sites: siteRows, improvementActions },
      t,
    );
    downloadCsv(`monthly-productivity-report-${report.period}.csv`, rows);
  };

  /** Closes or reopens the month shown, and shows the report that comes back. */
  const changeClose = async (action: 'close' | 'reopen') => {
    const month = selectedMonth;
    setChangingClose(true);
    setError(null);

    try {
      const next =
        action === 'close'
          ? await operationsService.closeMonth(month)
          : await operationsService.reopenMonth(month, (reopenReason ?? '').trim());
      // Another month was chosen while this one was being closed: its own report is on screen now.
      if (month !== shownMonth.current) return;
      setReopenReason(null);
      setReport(next);
    } catch (closeError) {
      if (month === shownMonth.current) setError(apiErrorMessage(closeError, t));
    } finally {
      setChangingClose(false);
    }
  };

  const monthEnded = selectedMonth < currentMonth();
  // How the areas stand is a fact about today, so only the running month points at them.
  const { cards } = useAreas(!monthEnded);
  const nameOf = useCallback(
    (userId: string) => {
      const member = members.find((candidate) => candidate.id === userId);
      return member ? memberName(member) : userId;
    },
    [members],
  );
  const watch = useMemo(
    () => (report ? watchItems({ report, previous, cards: monthEnded ? [] : cards, members, departments, nameOf }) : []),
    [report, previous, cards, monthEnded, members, departments, nameOf],
  );
  const units = report && unitRows(report, members, departments);
  const closedByName = (() => {
    const by = report?.closed?.by;
    if (!by) return null;
    const member = members.find((candidate) => candidate.id === by);

    return member ? memberName(member) : by;
  })();
  // Year first: the browser's own format put American dates in a Mongolian
  // sentence, and a date read the wrong way round is a different day.
  const closedOn = report?.closed ? localDay(new Date(report.closed.at)) : '';

  // The clipboard can be refused (an insecure address, a browser setting);
  // the button then says so rather than appearing to have worked.
  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(executiveSummary);
      setCopyStatus(t('monthlyReport.summaryCopied'));
    } catch {
      setCopyStatus(t('monthlyReport.copyUnavailable'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-[28px] font-bold leading-tight text-gray-900 dark:text-white">{t('monthlyReport.title')}</h1>
        </div>
        <div className="no-print flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1">
            <Button variant="outline" type="button" size="touch" className="!px-3" aria-label={t('monthHead.previousMonth')} onClick={() => setSelectedMonth(monthBefore(selectedMonth))}>
              <ChevronLeft aria-hidden="true" className="h-5 w-5" />
            </Button>
            <Input
              type="month"
              value={selectedMonth}
              onChange={(event) => setSelectedMonth(event.target.value || currentMonth())}
              aria-label={t('monthlyReport.reportMonth')}
              className="min-h-[44px]"
            />
            <Button variant="outline" type="button" size="touch" className="!px-3" aria-label={t('monthHead.nextMonth')} disabled={!monthEnded} onClick={() => setSelectedMonth(monthFrom(selectedMonth, 1))}>
              <ChevronRight aria-hidden="true" className="h-5 w-5" />
            </Button>
          </div>
          <Button type="button" variant="outline" size="touch" onClick={exportCsv} disabled={loading || !report}>
            {t('monthlyReport.exportCsv')}
          </Button>
          <Button variant="outline" type="button" size="touch" onClick={copySummary} disabled={loading || !report}>
            {t('monthlyReport.copySummary')}
          </Button>
          <Button variant="outline" type="button" size="touch" onClick={() => window.print()} disabled={loading || !report}>
            {t('monthlyReport.print')}
          </Button>
          {copyStatus && (
            <span role="status" className="text-sm text-gray-600 dark:text-gray-400">
              {copyStatus}
            </span>
          )}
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
            : may('reports:close') && (
                // A month still running keeps its button, switched off, with the reason beside it.
                <Button type="button" onClick={() => changeClose('close')} disabled={changingClose || !monthEnded}>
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
          <MonthFigures figures={headFigures(report, previous)} output={productivity === undefined ? undefined : outputPerHour(productivity, selectedMonth)} />

          <div className="flex flex-wrap items-stretch gap-[18px]">
            <MonthWatch items={watch} canRemind={!monthEnded && may('checkins:team')} className="min-w-0 flex-[3_1_520px]" />
            {/* The conclusion a manager writes; the box is not there for a reader while nothing is approved. */}
            <div className="min-w-0 flex-[2_1_340px] empty:hidden">
              <MonthSummaryCard month={selectedMonth} canWrite={may('reports:close')} />
            </div>
          </div>

          <MonthWeeks until={report.measurements?.referenceDay ?? localDay()} />

          {units && units.rows.length > 0 && <MonthUnits rows={units.rows} total={units.total} />}

          <h2 className="pt-4 text-[19px] font-semibold text-gray-900 dark:text-white">{t('monthHead.details')}</h2>

          <MonthlyMeasurementsCard
            measurements={report.measurements}
            nameOf={nameOf}
          />

          <WeeklyMeasurementsCard />

          {/* K5: the time this report took, by hand before the pilot and with the system during it. */}
          <ReportPrepCard month={selectedMonth} canRecord={may('reports:close')} />

          <MonthHistoryCard
            month={selectedMonth}
            refreshKey={report.closed ? String(report.closed.at) : 'open'}
            nameOf={(userId) => (userId ? nameOf(userId) : null)}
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

          {/* The month by person, department and site (components/reports/MonthlyBreakdownTables). */}
          <PeopleMonthTable peopleRows={peopleRows} />

          {Boolean(departmentRows.length) && <DepartmentMonthTable departmentRows={departmentRows} />}

          {siteRows.length > 1 && <SiteMonthTable siteRows={siteRows} />}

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
