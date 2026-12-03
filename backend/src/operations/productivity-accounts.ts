/**
 * Productivity accounts by department: output against the hours and people that made it (STATUS M&E 3).
 *
 * The platform measured delivery (K1, K2), quality (K3, K4) and discipline (K6), but never productivity itself:
 * output divided by input. The national model's Output sheet does it per sector (gross value added ÷ people
 * employed, its P1443); this is the same account per department and month. Output is what a department manager
 * types each month - revenue, value of work delivered, whatever the organisation agrees counts - and optionally
 * its payroll; hours come from the time the platform already records, people from who belongs to the department.
 *
 * Payroll is a department's total only: no person's pay is stored (operations/pay.ts keeps bands, not salaries),
 * and the personal data law gives no reason to start.
 */
import { MIN_GROUP } from './hr-analytics';
import { gapIndex, growth, round } from './indicator-math';

/** A department's figures for a month, as typed. */
export interface DepartmentOutputInput {
  departmentId: string;
  period: string;
  /** In ₮. */
  output: number;
  /** In ₮; null when not given. */
  payroll?: number | null;
}

export interface AccountRow {
  departmentId: string;
  period: string;
  output: number | null;
  hours: number;
  people: number;
  /** ₮ of output per recorded hour. */
  perHour: number | null;
  /** ₮ of output per person in the month. */
  perPerson: number | null;
  /** Payroll as a share of output, percent (the model's CE share). */
  payrollShare: number | null;
  /** Growth of output per hour from the previous month, percent. */
  perHourGrowth: number | null;
  /** The department's share of the organisation's output, percent. */
  shareOfOutput: number | null;
  /** Output per hour against the month's best department (100); null for a department under MIN_GROUP people. */
  gapIndex: number | null;
  /** Under MIN_GROUP people: its figures are shown, but it is not ranked against others. */
  small: boolean;
}

export interface AccountsInput {
  departments: Array<{ id: string }>;
  /** Members per department now: membership history is not kept, so a past month is read with today's people. */
  members: Map<string, number>;
  /** Hours recorded per department per month: `${departmentId}|${period}` → hours. */
  hours: Map<string, number>;
  outputs: DepartmentOutputInput[];
  months: string[];
}

const key = (departmentId: string, period: string) => `${departmentId}|${period}`;

/** Every department × month of `months`, oldest first, and the organisation's total per month. */
export const productivityAccounts = ({ departments, members, hours, outputs, months }: AccountsInput) => {
  const typed = new Map(outputs.map((row) => [key(row.departmentId, row.period), row]));
  const rows: AccountRow[] = [];

  for (const period of months) {
    const monthRows = departments.map((department) => {
      const entry = typed.get(key(department.id, period));
      const output = entry ? entry.output : null;
      const worked = round(hours.get(key(department.id, period)) ?? 0, 1);
      const people = members.get(department.id) ?? 0;
      return {
        departmentId: department.id,
        period,
        output,
        hours: worked,
        people,
        perHour: output !== null && worked > 0 ? round(output / worked, 0) : null,
        perPerson: output !== null && people > 0 ? round(output / people, 0) : null,
        payrollShare: output && entry?.payroll != null ? round((entry.payroll / output) * 100, 1) : null,
        perHourGrowth: null as number | null,
        shareOfOutput: null as number | null,
        gapIndex: null as number | null,
        small: people < MIN_GROUP,
      };
    });

    const total = monthRows.reduce((sum, row) => sum + (row.output ?? 0), 0);
    const gaps = gapIndex(monthRows.map((row) => ({ key: row.departmentId, value: row.small ? null : row.perHour })));
    for (const row of monthRows) {
      row.shareOfOutput = row.output !== null && total > 0 ? round((row.output / total) * 100, 1) : null;
      const gap = gaps.find((item) => item.key === row.departmentId)?.index ?? null;
      row.gapIndex = gap === null ? null : round(gap, 1);
      const before = rows.find((previous) => previous.departmentId === row.departmentId && previous.period === months[months.indexOf(period) - 1]);
      row.perHourGrowth = before ? (growth(before.perHour, row.perHour) === null ? null : round(growth(before.perHour, row.perHour) as number, 1)) : null;
      rows.push(row);
    }
  }

  const organisation = months.map((period) => {
    const monthRows = rows.filter((row) => row.period === period);
    const reported = monthRows.filter((row) => row.output !== null);
    const output = reported.length ? reported.reduce((sum, row) => sum + (row.output as number), 0) : null;
    // Output per hour counts only the hours of departments that reported output, so a department that typed
    // nothing does not dilute the others' figure with its hours.
    const hoursOfReported = reported.reduce((sum, row) => sum + row.hours, 0);
    const people = reported.reduce((sum, row) => sum + row.people, 0);
    return {
      period,
      output,
      hours: round(hoursOfReported, 1),
      people,
      perHour: output !== null && hoursOfReported > 0 ? round(output / hoursOfReported, 0) : null,
      perPerson: output !== null && people > 0 ? round(output / people, 0) : null,
      departmentsReported: reported.length,
    };
  });

  return { rows, organisation };
};

/**
 * Output per person a year in million ₮, for setting beside the national sector figure: the months that have
 * output, scaled to twelve. Null with none.
 */
export const annualPerPersonMillion = (organisation: Array<{ perPerson: number | null }>) => {
  const months = organisation.filter((month) => month.perPerson !== null).slice(-12);
  if (!months.length) return null;
  const mean = months.reduce((sum, month) => sum + (month.perPerson as number), 0) / months.length;
  return round((mean * 12) / 1_000_000, 2);
};

/** One month's typed output, or the field that is wrong. */
export const cleanOutput = (input: Record<string, unknown> | null | undefined) => {
  const raw = input ?? {};
  const output = Number(raw.output);
  if (raw.output === undefined || raw.output === null || raw.output === '' || !Number.isFinite(output) || output < 0 || output > 1e13) {
    return { invalid: 'output' } as const;
  }
  const payrollRaw = raw.payroll;
  const payroll = payrollRaw === undefined || payrollRaw === null || payrollRaw === '' ? null : Number(payrollRaw);
  if (payroll !== null && (!Number.isFinite(payroll) || payroll < 0 || payroll > 1e13)) return { invalid: 'payroll' } as const;
  const note = typeof raw.note === 'string' ? raw.note.trim().slice(0, 300) : '';
  return { output, payroll, note };
};
