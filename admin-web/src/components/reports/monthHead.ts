/**
 * What stands at the top of the monthly report (pages/MonthlyReportPage): five figures against the month before
 * (MonthFigures), up to three things to look at (MonthWatch) and the table by department (MonthUnits). Pure functions
 * over the two months' reports, which carry the server's own K1, K2, K3 and K6 (backend monthly-measurements.ts);
 * nothing is measured here a second time. monthHead.test.ts states the rules.
 */
import type { Productivity } from '../../services/monitoring.service';
import type { OperationsMonthlyReport, ReportMeasurement } from '../../types/operations.types';
import type { Department, TeamUser } from '../../types/people.types';
import { mondayOf } from './weeklyMeasurements';
import type { AreaCardData } from '../fives/areas';

/** The month before a month, both YYYY-MM. */
export const monthBefore = (month: string) => monthFrom(month, -1);

/** The month `by` months away. */
export const monthFrom = (month: string, by: number) => {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
};

export type HeadKey = 'onTime' | 'audit' | 'late' | 'checkins';

export interface HeadFigure {
  key: HeadKey;
  unit: '%' | '';
  /** Null when nothing was counted: shown as a dash, never as nought. */
  value: number | null;
  before: number | null;
  /** Against the month before; absent when either month has no figure or they are the same. */
  change?: number;
  better?: boolean;
}

const rateOf = (measure?: ReportMeasurement) => (measure?.value == null ? null : Math.round(measure.value));

/** How many tasks were late at the month's end (or today). A month saved before K2 was counted has none to show. */
export const lateCount = (report?: OperationsMonthlyReport | null) =>
  report?.measurements?.lateWork && report.measurements.referenceDay ? report.measurements.lateWork.denominator : null;

export const headFigures = (report: OperationsMonthlyReport, previous?: OperationsMonthlyReport | null): HeadFigure[] => {
  const now = report.measurements;
  const then = previous?.measurements;
  const figure = (key: HeadKey, unit: '%' | '', value: number | null, before: number | null, higherIsBetter = true): HeadFigure => {
    const change = value !== null && before !== null && value !== before ? value - before : undefined;
    return { key, unit, value, before, change, better: change === undefined ? undefined : change > 0 === higherIsBetter };
  };
  return [
    figure('onTime', '%', rateOf(now?.onTimeDelivery), rateOf(then?.onTimeDelivery)),
    figure('audit', '%', rateOf(now?.zoneAuditScore), rateOf(then?.zoneAuditScore)),
    figure('late', '', lateCount(report), lateCount(previous), false),
    figure('checkins', '%', rateOf(now?.checkinRate), rateOf(then?.checkinRate)),
  ];
};

/** ₮ of output per recorded hour in the month and the month before it, from the departments' typed output. */
export const outputPerHour = (productivity: Productivity | null, month: string) => {
  const of = (period: string) => productivity?.organisation.find((row) => row.period === period)?.perHour ?? null;
  const value = of(month);
  const before = of(monthBefore(month));
  return { value, before, change: value !== null && before ? Math.round(((value - before) / before) * 100) || undefined : undefined };
};

export type WatchItem =
  | { kind: 'late'; count: number; before: number | null; held: number; names: string[] }
  | { kind: 'areas'; count: number; codes: string[]; fell?: { code: string; from: number; to: number } }
  | { kind: 'checkins'; week: string; count: number; units: Array<{ name: string | null; count: number }> }
  | { kind: 'onTime'; value: number; before: number };

/** «Анхаарах 3 зүйл». */
const MOST = 3;

export interface WatchInput {
  report: OperationsMonthlyReport;
  previous?: OperationsMonthlyReport | null;
  /** Areas as they stand now; empty for a month that has ended, whose areas may have changed since. */
  cards: AreaCardData[];
  members: TeamUser[];
  departments: Department[];
  nameOf: (userId: string) => string;
}

export const watchItems = ({ report, previous, cards, members, departments, nameOf }: WatchInput): WatchItem[] => {
  const items: WatchItem[] = [];

  const late = lateCount(report);
  if (late) {
    const most = (report.delivery ?? [])
      .filter((person) => person.userId && person.late)
      .sort((a, b) => b.late - a.late)
      .slice(0, MOST);
    items.push({
      kind: 'late',
      count: late,
      before: lateCount(previous),
      held: most.reduce((sum, person) => sum + person.late, 0),
      names: most.map((person) => nameOf(person.userId!)),
    });
  }

  const below = cards.filter((card) => card.below);
  if (below.length) {
    const fell = below.filter((card) => (card.change ?? 0) < 0).sort((a, b) => a.change! - b.change!)[0];
    const codeOf = (card: AreaCardData) => card.zone.code || card.zone.name;
    items.push({
      kind: 'areas',
      count: below.length,
      codes: below.slice(0, MOST).map(codeOf),
      fell: fell && { code: codeOf(fell), from: fell.score! - fell.change!, to: fell.score! },
    });
  }

  const day = report.measurements?.referenceDay;
  if (day) {
    const week = mondayOf(day);
    const missing = (report.measurements?.evidence?.checkinMissing ?? []).filter((entry) => entry.week === week);
    if (missing.length) {
      const perUnit = new Map<string, number>();
      missing.forEach(({ userId }) => {
        const id = members.find((member) => member.id === userId)?.departmentId ?? '';
        const known = departments.some((department) => department.id === id) ? id : '';
        perUnit.set(known, (perUnit.get(known) ?? 0) + 1);
      });
      items.push({
        kind: 'checkins',
        week,
        count: missing.length,
        units: [...perUnit]
          .map(([id, count]) => ({ name: departments.find((department) => department.id === id)?.name ?? null, count }))
          .sort((a, b) => b.count - a.count),
      });
    }
  }

  const [onTime] = headFigures(report, previous);
  if (onTime.better === false) items.push({ kind: 'onTime', value: onTime.value!, before: onTime.before! });

  return items.slice(0, MOST);
};

export interface UnitRow {
  id: string;
  /** Null for the row of whatever belongs to no department. */
  name: string | null;
  people: number;
  done: number;
  /** Null when no finished work had a due day; undefined from a server that does not split K1 and K2 by person. */
  onTime?: number | null;
  late?: number;
  hours: number;
}

/**
 * One row per department and one for the rest: people with no department, those who have left, and late work nobody
 * was given. The last row, `total`, repeats the report's own totals, and the rows add up to it.
 */
export const unitRows = (report: OperationsMonthlyReport, members: TeamUser[], departments: Department[]) => {
  const split = report.delivery;
  const known = new Set(departments.map((department) => department.id));
  const homeOf = new Map(members.map((member) => [member.id, member.departmentId && known.has(member.departmentId) ? member.departmentId : '']));
  const unitOf = (userId: string | null) => (userId ? (homeOf.get(userId) ?? '') : '');
  const share = (onTime: number, dated: number) => (dated ? Math.round((onTime / dated) * 100) : null);

  const rowOf = (id: string, name: string | null, belongs: (unit: string) => boolean): UnitRow => {
    const people = (report.people ?? []).filter((person) => belongs(unitOf(person.userId)));
    const parts = split?.filter((part) => belongs(unitOf(part.userId)));
    const sum = (key: 'onTime' | 'dated' | 'late') => (parts ?? []).reduce((total, part) => total + part[key], 0);
    return {
      id,
      name,
      people: members.filter((member) => belongs(unitOf(member.id))).length,
      done: people.reduce((total, person) => total + person.completedTasks, 0),
      onTime: parts && share(sum('onTime'), sum('dated')),
      late: parts && sum('late'),
      hours: people.reduce((total, person) => total + person.hours, 0),
    };
  };

  const rows = departments.map((department) => rowOf(department.id, department.name, (unit) => unit === department.id));
  const rest = rowOf('', null, (unit) => unit === '');
  if (rest.people || rest.done || rest.late || rest.hours) rows.push(rest);
  return { rows, total: rowOf('total', null, () => true) };
};
