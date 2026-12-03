/**
 * Monitoring and evaluation (M&E): the framework of pillars and indicators with their series, readings, composite
 * index, what-ifs and relationships (me-framework.ts), and the productivity accounts by department with the
 * national benchmark (productivity-accounts.ts, national-benchmark.ts).
 *
 * Indicators the platform can count are read from the monthly report (report-archive.service.ts: the stored copy
 * of a closed month, live otherwise), so a framework never asks anybody to type K1 again. Reports are built for at
 * most REPORT_MONTHS months per request, once each, and shared by every indicator that needs them.
 */
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, Repository } from 'typeorm';
import { Organization } from '../organizations/entities/organization.entity';
import { apiError, ErrorCode } from '../shared/errors/api-error';
import { User } from '../users/entities/user.entity';
import { Department } from './entities/department.entity';
import { DepartmentOutput, MeIndicator, MePillar, MeValue } from './entities/me.entity';
import { ForecastMethod, isMonth, monthIndex, monthRange, Point, addMonths } from './indicator-math';
import {
  cleanIndicator,
  cleanPillar,
  cleanValue,
  compositeSeries,
  Direction,
  IndicatorDefinition,
  IndicatorSource,
  MAX_INDICATORS,
  MAX_PILLARS,
  readIndicator,
  relationship,
  seriesMonths,
  simulateIndicator,
} from './me-framework';
import { MonthlyReport } from './monthly-report';
import { compareWithSector, isSectorCode, SECTOR_PRODUCTIVITY, BENCHMARK_SOURCE } from './national-benchmark';
import { clockFrom } from './organization-clock';
import { setOrganizationSetting } from './organization-settings';
import { annualPerPersonMillion, cleanOutput, productivityAccounts } from './productivity-accounts';
import { ReportArchiveService } from './report-archive.service';
import { todayIn } from './task-completion';

type CurrentUser = { id?: string; organizationId?: string; role?: string };

/** The months a request builds monthly reports for: enough for a year's trend, bounded in cost. */
export const REPORT_MONTHS = 12;

/** Sources counted from the monthly report, and how each is read from it. Null where the month measured nothing. */
const fromReport: Partial<Record<IndicatorSource, (report: MonthlyReport) => number | null>> = {
  on_time_rate: (report) => report.measurements.onTimeDelivery.value,
  late_days: (report) => report.measurements.lateWork.value,
  audit_score: (report) => report.measurements.zoneAuditScore.value,
  fix_days: (report) => report.measurements.fixClosureDays.value,
  checkin_rate: (report) => report.measurements.checkinRate.value,
  work_linkage: (report) => report.measurements.workLinkage.value,
  completion_rate: (report) =>
    report.totals.plannedTasks > 0 ? Math.round((report.totals.plannedCompleted / report.totals.plannedTasks) * 1000) / 10 : null,
  hours: (report) => (report.totals.totalHours > 0 ? Math.round(report.totals.totalHours * 10) / 10 : null),
};

/** One indicator as another module shows it (MeService.readings). */
export interface IndicatorSummary {
  id: string;
  name: string;
  unit: string;
  direction: string;
  targetValue: number | null;
  targetPeriod: string | null;
  latest: Point | null;
  status: string;
}

@Injectable()
export class MeService {
  constructor(
    @InjectRepository(MePillar) private readonly pillars: Repository<MePillar>,
    @InjectRepository(MeIndicator) private readonly indicators: Repository<MeIndicator>,
    @InjectRepository(MeValue) private readonly values: Repository<MeValue>,
    @InjectRepository(DepartmentOutput) private readonly outputs: Repository<DepartmentOutput>,
    @InjectRepository(Department) private readonly departments: Repository<Department>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Organization) private readonly organizations: Repository<Organization>,
    private readonly archive: ReportArchiveService,
  ) {}

  private organizationOf(user: CurrentUser) {
    if (!user?.organizationId) throw apiError(ErrorCode.AuthOrganizationRequired);
    return user.organizationId;
  }

  /** The organisation's current month and its M&E settings (the sector it compares itself with). */
  private async context(organizationId: string) {
    const organization = await this.organizations.findOne({ where: { id: organizationId } });
    const settings = (organization?.settings ?? {}) as Record<string, unknown>;
    const me = (settings.me ?? {}) as Record<string, unknown>;
    return {
      month: todayIn(clockFrom(organization?.settings).timeZone).slice(0, 7),
      sector: isSectorCode(me.sector) ? (me.sector as string) : null,
    };
  }

  /** Monthly reports for the months asked, oldest first, newest REPORT_MONTHS at most, none after `current`. */
  private async reports(user: CurrentUser, months: string[], current: string) {
    const wanted = months.filter((month) => monthIndex(month) <= monthIndex(current)).slice(-REPORT_MONTHS);
    const reports = new Map<string, MonthlyReport>();
    // One after another: each live month reads that month's records, and a burst of twelve is not worth the load.
    for (const month of wanted) reports.set(month, (await this.archive.monthlyReport(user, month)) as unknown as MonthlyReport);
    return reports;
  }

  private definition(row: MeIndicator): IndicatorDefinition {
    return {
      id: row.id,
      name: row.name,
      pillarId: row.pillarId ?? null,
      unit: row.unit,
      direction: row.direction as Direction,
      source: row.source as IndicatorSource,
      departmentId: row.departmentId ?? null,
      baselinePeriod: row.baselinePeriod ?? null,
      baselineValue: row.baselineValue ?? null,
      targetPeriod: row.targetPeriod ?? null,
      targetValue: row.targetValue ?? null,
      weight: row.weight,
      forecastMethod: row.forecastMethod as ForecastMethod,
    };
  }

  // ── The productivity accounts ────────────────────────────────────────────────────────────────────────────

  /** Hours per department per month, from the reports' per-person rows and who belongs where. */
  private async accounts(organizationId: string, months: string[], reports: Map<string, MonthlyReport>) {
    const [departments, users, outputs] = await Promise.all([
      this.departments.find({ where: { organizationId }, order: { name: 'ASC' } }),
      this.users.find({ where: { organizationId }, select: ['id', 'departmentId', 'isActive'] }),
      months.length
        ? this.outputs.find({ where: { organizationId, period: Between(months[0], months[months.length - 1]) } })
        : Promise.resolve([]),
    ]);
    const departmentOf = new Map(users.filter((member) => member.departmentId).map((member) => [member.id, member.departmentId as string]));
    const members = new Map<string, number>();
    for (const member of users) {
      if (member.isActive && member.departmentId) members.set(member.departmentId, (members.get(member.departmentId) ?? 0) + 1);
    }
    const hours = new Map<string, number>();
    for (const [period, report] of reports) {
      for (const person of report.people ?? []) {
        const department = departmentOf.get(person.userId);
        if (!department) continue;
        const key = `${department}|${period}`;
        hours.set(key, (hours.get(key) ?? 0) + Number(person.hours || 0));
      }
    }
    const accounts = productivityAccounts({
      departments,
      members,
      hours,
      outputs: outputs.map((row) => ({ departmentId: row.departmentId, period: row.period, output: row.output, payroll: row.payroll ?? null })),
      months,
    });
    return { departments, outputs, ...accounts };
  }

  /** The productivity accounts over `from`..`to` (the last REPORT_MONTHS months by default), and the benchmark. */
  async productivity(user: CurrentUser, query: { from?: string; to?: string }) {
    const organizationId = this.organizationOf(user);
    const { month, sector } = await this.context(organizationId);
    const to = isMonth(query.to) && monthIndex(query.to) <= monthIndex(month) ? query.to : month;
    const from = isMonth(query.from) && monthIndex(query.from) <= monthIndex(to) ? query.from : addMonths(to, -(REPORT_MONTHS - 1));
    const months = monthRange(from, to).slice(-REPORT_MONTHS);
    const reports = await this.reports(user, months, month);
    const { departments, outputs, rows, organisation } = await this.accounts(organizationId, months, reports);
    const perPerson = annualPerPersonMillion(organisation);
    return {
      months,
      departments: departments.map((department) => ({ id: department.id, name: department.name })),
      rows,
      organisation,
      notes: outputs.filter((row) => row.note).map((row) => ({ departmentId: row.departmentId, period: row.period, note: row.note })),
      benchmark: {
        sector,
        source: BENCHMARK_SOURCE,
        sectors: SECTOR_PRODUCTIVITY.map((row) => ({ code: row.code, name: row.name })),
        annualPerPersonMillion: perPerson,
        comparison: compareWithSector(sector, Number(to.slice(0, 4)), perPerson),
        total: compareWithSector('total', Number(to.slice(0, 4)), perPerson),
      },
    };
  }

  /** A department's output (and payroll) for a month, typed or corrected. */
  async saveOutput(user: CurrentUser, departmentId: string, period: string, input: Record<string, unknown>) {
    const organizationId = this.organizationOf(user);
    if (!isMonth(period)) throw apiError(ErrorCode.ValidationFailed, 'period');
    const { month } = await this.context(organizationId);
    if (monthIndex(period) > monthIndex(month)) throw apiError(ErrorCode.ValidationFailed, 'period');
    const department = await this.departments.findOne({ where: { id: departmentId, organizationId } });
    if (!department) throw apiError(ErrorCode.ResourceNotFound, 'Department');
    const clean = cleanOutput(input);
    if ('invalid' in clean) throw apiError(ErrorCode.ValidationFailed, clean.invalid);
    const existing = await this.outputs.findOne({ where: { organizationId, departmentId, period } });
    const row = existing ?? this.outputs.create({ organizationId, departmentId, period });
    Object.assign(row, clean, { enteredBy: user.id ?? null });
    const saved = await this.outputs.save(row);
    return { departmentId, period, output: saved.output, payroll: saved.payroll ?? null, note: saved.note };
  }

  async removeOutput(user: CurrentUser, departmentId: string, period: string) {
    const organizationId = this.organizationOf(user);
    const row = await this.outputs.findOne({ where: { organizationId, departmentId, period } });
    if (!row) throw apiError(ErrorCode.ResourceNotFound, 'Department output');
    await this.outputs.softRemove(row);
    return { removed: true };
  }

  /** The ISIC section the organisation compares its productivity with, or null to stop comparing. */
  async setSector(user: CurrentUser, input: Record<string, unknown>) {
    const organizationId = this.organizationOf(user);
    const sector = input?.sector === null || input?.sector === '' ? null : input?.sector;
    if (sector !== null && !isSectorCode(sector)) throw apiError(ErrorCode.ValidationFailed, 'sector');
    await setOrganizationSetting(this.organizations, organizationId, 'me', { sector });
    return { sector };
  }

  // ── The framework ─────────────────────────────────────────────────────────────────────────────────────────

  /** Every indicator's series over `months`: typed values, or counted from the reports and the accounts. */
  private async seriesFor(user: CurrentUser, organizationId: string, rows: MeIndicator[], months: string[], current: string) {
    const needsReports = rows.some((row) => row.source !== 'manual');
    const reports = needsReports ? await this.reports(user, months, current) : new Map<string, MonthlyReport>();
    const accounts = rows.some((row) => row.source === 'output_per_hour') ? await this.accounts(organizationId, [...reports.keys()], reports) : null;
    const typed = rows.some((row) => row.source === 'manual')
      ? await this.values.find({
          where: { organizationId, indicatorId: In(rows.filter((row) => row.source === 'manual').map((row) => row.id)), period: Between(months[0], months[months.length - 1]) },
        })
      : [];

    const series = new Map<string, Point[]>();
    for (const row of rows) {
      series.set(
        row.id,
        months.map((period): Point => {
          if (row.source === 'manual') {
            return { period, value: typed.find((value) => value.indicatorId === row.id && value.period === period)?.value ?? null };
          }
          if (row.source === 'output_per_hour') {
            const figure = row.departmentId
              ? accounts?.rows.find((account) => account.departmentId === row.departmentId && account.period === period)?.perHour
              : accounts?.organisation.find((account) => account.period === period)?.perHour;
            return { period, value: figure ?? null };
          }
          const report = reports.get(period);
          const read = fromReport[row.source as IndicatorSource];
          return { period, value: report && read ? read(report) : null };
        }),
      );
    }
    return series;
  }

  /**
   * The whole framework over `from`..`to` (the last two years by default): pillars, indicators with their series
   * and readings, and the composite index for the organisation and each pillar.
   */
  async framework(user: CurrentUser, query: { from?: string; to?: string }) {
    const organizationId = this.organizationOf(user);
    const { month, sector } = await this.context(organizationId);
    const to = isMonth(query.to) ? query.to : month;
    const months = seriesMonths(to, query.from);
    const [pillars, rows] = await Promise.all([
      this.pillars.find({ where: { organizationId }, order: { position: 'ASC', createdAt: 'ASC' } }),
      this.indicators.find({ where: { organizationId }, order: { createdAt: 'ASC' } }),
    ]);
    const series = rows.length ? await this.seriesFor(user, organizationId, rows, months, month) : new Map<string, Point[]>();
    const items = rows.map((row) => ({ indicator: this.definition(row), series: series.get(row.id) ?? [] }));

    return {
      month,
      months,
      sector,
      pillars: pillars.map((pillar) => ({
        id: pillar.id,
        name: pillar.name,
        description: pillar.description,
        position: pillar.position,
        composite: compositeSeries(
          items.filter((item) => item.indicator.pillarId === pillar.id),
          months,
        ),
      })),
      indicators: items.map(({ indicator, series: points }) => ({ ...indicator, series: points, reading: readIndicator(indicator, points) })),
      composite: compositeSeries(items, months),
    };
  }

  /**
   * The organisation's indicators as a short list to choose from (directives, M14): no series, nothing computed.
   */
  async choices(user: CurrentUser) {
    const organizationId = this.organizationOf(user);
    const rows = await this.indicators.find({ where: { organizationId }, order: { name: 'ASC' } });
    return rows.map((row) => ({ id: row.id, name: row.name, unit: row.unit }));
  }

  /**
   * Where each of the given indicators stands now - latest measured month, target and status - as the framework
   * would read it, for a module that refers to them (directives, M14). Unknown ids are left out.
   */
  async readings(user: CurrentUser, ids: string[]) {
    const organizationId = this.organizationOf(user);
    if (!ids.length) return new Map<string, IndicatorSummary>();
    const { month } = await this.context(organizationId);
    const rows = await this.indicators.find({ where: { organizationId, id: In(ids) } });
    const months = seriesMonths(month);
    const series = rows.length ? await this.seriesFor(user, organizationId, rows, months, month) : new Map<string, Point[]>();
    return new Map<string, IndicatorSummary>(
      rows.map((row) => {
        const indicator = this.definition(row);
        const reading = readIndicator(indicator, series.get(row.id) ?? []);
        return [
          row.id,
          {
            id: row.id,
            name: row.name,
            unit: row.unit,
            direction: indicator.direction,
            targetValue: indicator.targetValue ?? null,
            targetPeriod: indicator.targetPeriod ?? null,
            latest: reading.latest,
            status: reading.status,
          },
        ];
      }),
    );
  }

  private async pillarIn(organizationId: string, id: string) {
    const pillar = await this.pillars.findOne({ where: { id, organizationId } });
    if (!pillar) throw apiError(ErrorCode.ResourceNotFound, 'Pillar');
    return pillar;
  }

  private async indicatorIn(organizationId: string, id: string) {
    const indicator = await this.indicators.findOne({ where: { id, organizationId } });
    if (!indicator) throw apiError(ErrorCode.ResourceNotFound, 'Indicator');
    return indicator;
  }

  async createPillar(user: CurrentUser, input: Record<string, unknown>) {
    const organizationId = this.organizationOf(user);
    const clean = cleanPillar(input);
    if ('invalid' in clean) throw apiError(ErrorCode.ValidationFailed, clean.invalid);
    if ((await this.pillars.count({ where: { organizationId } })) >= MAX_PILLARS) throw apiError(ErrorCode.ValidationFailed, 'pillars');
    return this.pillars.save(this.pillars.create({ organizationId, ...clean }));
  }

  async updatePillar(user: CurrentUser, id: string, input: Record<string, unknown>) {
    const organizationId = this.organizationOf(user);
    const pillar = await this.pillarIn(organizationId, id);
    const clean = cleanPillar({ name: pillar.name, description: pillar.description, position: pillar.position, ...input });
    if ('invalid' in clean) throw apiError(ErrorCode.ValidationFailed, clean.invalid);
    return this.pillars.save(Object.assign(pillar, clean));
  }

  /** Removes a pillar; its indicators stay, under no pillar, rather than vanishing with it. */
  async removePillar(user: CurrentUser, id: string) {
    const organizationId = this.organizationOf(user);
    const pillar = await this.pillarIn(organizationId, id);
    await this.indicators.update({ organizationId, pillarId: id }, { pillarId: null });
    await this.pillars.softRemove(pillar);
    return { removed: true };
  }

  /** The cleaned indicator, its pillar and department checked to be the organisation's own. */
  private async checkedIndicator(organizationId: string, input: Record<string, unknown>) {
    const clean = cleanIndicator(input);
    if ('invalid' in clean) throw apiError(ErrorCode.ValidationFailed, clean.invalid);
    if (clean.pillarId) await this.pillarIn(organizationId, clean.pillarId);
    if (clean.departmentId && !(await this.departments.findOne({ where: { id: clean.departmentId, organizationId } }))) {
      throw apiError(ErrorCode.ResourceNotFound, 'Department');
    }
    return clean;
  }

  async createIndicator(user: CurrentUser, input: Record<string, unknown>) {
    const organizationId = this.organizationOf(user);
    const clean = await this.checkedIndicator(organizationId, input);
    if ((await this.indicators.count({ where: { organizationId } })) >= MAX_INDICATORS) throw apiError(ErrorCode.ValidationFailed, 'indicators');
    return this.indicators.save(this.indicators.create({ organizationId, ...clean, createdBy: user.id ?? null }));
  }

  async updateIndicator(user: CurrentUser, id: string, input: Record<string, unknown>) {
    const organizationId = this.organizationOf(user);
    const indicator = await this.indicatorIn(organizationId, id);
    const clean = await this.checkedIndicator(organizationId, { ...this.definition(indicator), ...input });
    return this.indicators.save(Object.assign(indicator, clean));
  }

  async removeIndicator(user: CurrentUser, id: string) {
    const organizationId = this.organizationOf(user);
    await this.indicators.softRemove(await this.indicatorIn(organizationId, id));
    return { removed: true };
  }

  /** A typed indicator's value for a month; counted indicators are read from the records and refuse one. */
  async saveValue(user: CurrentUser, id: string, period: string, input: Record<string, unknown>) {
    const organizationId = this.organizationOf(user);
    const indicator = await this.indicatorIn(organizationId, id);
    if (indicator.source !== 'manual') throw apiError(ErrorCode.ValidationFailed, 'source');
    if (!isMonth(period)) throw apiError(ErrorCode.ValidationFailed, 'period');
    const value = cleanValue(input?.value);
    if (value === null) throw apiError(ErrorCode.ValidationFailed, 'value');
    const existing = await this.values.findOne({ where: { indicatorId: id, period } });
    const row = existing ?? this.values.create({ organizationId, indicatorId: id, period });
    Object.assign(row, { value, enteredBy: user.id ?? null });
    const saved = await this.values.save(row);
    return { indicatorId: id, period, value: saved.value };
  }

  async removeValue(user: CurrentUser, id: string, period: string) {
    const organizationId = this.organizationOf(user);
    await this.indicatorIn(organizationId, id);
    const row = await this.values.findOne({ where: { organizationId, indicatorId: id, period } });
    if (!row) throw apiError(ErrorCode.ResourceNotFound, 'Indicator value');
    await this.values.softRemove(row);
    return { removed: true };
  }

  /** The indicator's forecast at `monthlyGrowth` % a month, beside its own, and the difference (me-framework.ts). */
  async simulate(user: CurrentUser, id: string, input: Record<string, unknown>) {
    const organizationId = this.organizationOf(user);
    const monthlyGrowth = Number(input?.monthlyGrowth);
    if (input?.monthlyGrowth === undefined || input?.monthlyGrowth === null || !Number.isFinite(monthlyGrowth) || monthlyGrowth < -50 || monthlyGrowth > 100) {
      throw apiError(ErrorCode.ValidationFailed, 'monthlyGrowth');
    }
    const row = await this.indicatorIn(organizationId, id);
    const { month } = await this.context(organizationId);
    const months = seriesMonths(month);
    const series = (await this.seriesFor(user, organizationId, [row], months, month)).get(row.id) ?? [];
    return { indicatorId: id, monthlyGrowth, ...simulateIndicator(this.definition(row), series, monthlyGrowth) };
  }

  /** Whether one indicator moves with up to three others over the months all were measured (me-framework.ts). */
  async relationship(user: CurrentUser, input: Record<string, unknown>) {
    const organizationId = this.organizationOf(user);
    const yId = typeof input?.indicatorId === 'string' ? input.indicatorId : '';
    const xIds = Array.isArray(input?.withIds) ? [...new Set(input.withIds.filter((id): id is string => typeof id === 'string'))] : [];
    if (!yId || !xIds.length || xIds.length > 3 || xIds.includes(yId)) throw apiError(ErrorCode.ValidationFailed, 'withIds');
    const rows = await Promise.all([yId, ...xIds].map((id) => this.indicatorIn(organizationId, id)));
    const { month } = await this.context(organizationId);
    const months = seriesMonths(month);
    const series = await this.seriesFor(user, organizationId, rows, months, month);
    const named = (row: MeIndicator) => ({ name: row.id, series: series.get(row.id) ?? [] });
    return { indicatorId: yId, withIds: xIds, ...relationship(named(rows[0]), rows.slice(1).map(named)) };
  }
}
