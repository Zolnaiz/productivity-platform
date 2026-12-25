/** Unit tests for monthHead.ts and demoMeasurements.ts: the top of the monthly report. */
import { describe, expect, it } from 'vitest';
import type { AuditRun, MonthlyMeasurements, OperationsMonthlyReport, ReportMeasurement, WorkTask } from '../../types/operations.types';
import type { Department, TeamUser } from '../../types/people.types';
import type { AreaCardData } from '../fives/areas';
import { demoMeasurements } from './demoMeasurements';
import { headFigures, monthBefore, monthFrom, outputPerHour, unitRows, watchItems } from './monthHead';

const rate = (value: number | null, numerator = 0, denominator = 0): ReportMeasurement => ({ value, numerator, denominator, excluded: 0 });
const month = (measures: Partial<MonthlyMeasurements>, rest: Partial<OperationsMonthlyReport> = {}) =>
  ({
    period: '2026-12',
    measurements: { version: 2, timeZone: 'Asia/Ulaanbaatar', referenceDay: '2026-12-23', onTimeDelivery: rate(null), zoneAuditScore: rate(null), workLinkage: rate(null), ...measures },
    ...rest,
  }) as OperationsMonthlyReport;

const departments = [{ id: 'd1', name: 'Assembly' }] as Department[];
const members = [
  { id: 'u1', departmentId: 'd1' },
  { id: 'u2', departmentId: 'gone' },
] as TeamUser[];
const card = (code: string, score: number, change?: number) => ({ zone: { code }, score, change, below: score < 85 }) as unknown as AreaCardData;

describe('the figures against the month before', () => {
  it('crosses a year', () => {
    expect(monthBefore('2027-01')).toBe('2026-12');
    expect(monthFrom('2026-12', 1)).toBe('2027-01');
  });

  it('knows that less late work is better and a higher rate is', () => {
    const now = month({ onTimeDelivery: rate(63.6), lateWork: rate(4, 88, 22), zoneAuditScore: rate(81) });
    const then = month({ onTimeDelivery: rate(39.1), lateWork: rate(3, 42, 14), zoneAuditScore: rate(81.2) });
    expect(headFigures(now, then)).toMatchObject([
      { key: 'onTime', value: 64, before: 39, change: 25, better: true },
      { key: 'audit', value: 81, before: 81, change: undefined, better: undefined },
      { key: 'late', value: 22, before: 14, change: 8, better: false },
      { key: 'checkins', value: null, before: null },
    ]);
  });

  it('counts output only where it was entered', () => {
    const productivity = { organisation: [{ period: '2026-11', perHour: 1000 }, { period: '2026-12', perHour: 1250 }] } as never;
    expect(outputPerHour(productivity, '2026-12')).toEqual({ value: 1250, before: 1000, change: 25 });
    expect(outputPerHour(null, '2026-12').value).toBeNull();
  });
});

describe('what to look at', () => {
  const input = { cards: [], members, departments, nameOf: (id: string) => id.toUpperCase() };

  it('says who holds the late work, which areas fell and whose check-ins are missing this week', () => {
    const report = month(
      {
        lateWork: rate(4, 12, 3),
        evidence: {
          lateWork: [],
          fixClosureDays: [],
          checkinMissing: [{ userId: 'u1', week: '2026-12-21' }, { userId: 'u2', week: '2026-12-21' }, { userId: 'u1', week: '2026-12-14' }],
        },
      },
      { delivery: [{ userId: null, onTime: 0, dated: 0, late: 1 }, { userId: 'u1', onTime: 0, dated: 0, late: 2 }] },
    );
    expect(watchItems({ ...input, report, cards: [card('A05', 66, -16), card('A08', 67), card('A02', 90, -5)] })).toEqual([
      { kind: 'late', count: 3, before: null, held: 2, names: ['U1'] },
      { kind: 'areas', count: 2, codes: ['A05', 'A08'], fell: { code: 'A05', from: 82, to: 66 } },
      { kind: 'checkins', week: '2026-12-21', count: 2, units: [{ name: 'Assembly', count: 1 }, { name: null, count: 1 }] },
    ]);
  });

  it('stays quiet about a good month', () => {
    expect(watchItems({ ...input, report: month({ lateWork: rate(null) }) })).toEqual([]);
  });
});

describe('the month by department', () => {
  const people = [
    { userId: 'u1', completedTasks: 3, hours: 10 },
    { userId: 'left', completedTasks: 1, hours: 2 },
  ] as OperationsMonthlyReport['people'];

  it('adds up to the total, with those who left and work nobody was given in the last row', () => {
    const delivery = [
      { userId: 'u1', onTime: 2, dated: 3, late: 1 },
      { userId: null, onTime: 0, dated: 0, late: 2 },
    ];
    const { rows, total } = unitRows(month({}, { people, delivery }), members, departments);
    expect(rows).toEqual([
      { id: 'd1', name: 'Assembly', people: 1, done: 3, onTime: 67, late: 1, hours: 10 },
      { id: '', name: null, people: 1, done: 1, onTime: null, late: 2, hours: 2 },
    ]);
    expect(total).toMatchObject({ people: 2, done: 4, onTime: 67, late: 3, hours: 12 });
  });

  it('leaves the split out when the server does not send it', () => {
    expect(unitRows(month({}, { people }), members, departments).total).toMatchObject({ onTime: undefined, late: undefined, done: 4 });
  });
});

describe('the demo, measured in the browser', () => {
  it('follows the server’s rules for on-time work, late work and area checks', () => {
    const tasks = [
      { id: 'a', status: 'done', completedAt: '2026-06-10', dueDate: '2026-06-10', assigneeId: 'u1' },
      { id: 'b', status: 'done', completedAt: '2026-06-12', dueDate: '2026-06-10', assigneeId: 'u1' },
      { id: 'c', status: 'todo', dueDate: '2026-06-20' },
      { id: 'd', status: 'backlog', dueDate: '2026-06-01' },
    ] as WorkTask[];
    const runs = [
      { zoneId: 'z', status: 'submitted', score: 80, createdAt: '2026-06-05' },
      { status: 'submitted', score: 10, createdAt: '2026-06-05' },
    ] as AuditRun[];
    const { measurements, delivery } = demoMeasurements(tasks, runs, { from: '2026-06-01', to: '2026-06-30' }, '2026-07-15');
    expect(measurements.onTimeDelivery.value).toBe(50);
    expect(measurements.lateWork).toMatchObject({ value: 10, denominator: 1 });
    expect(measurements.zoneAuditScore.value).toBe(80);
    expect(delivery).toEqual([
      { userId: 'u1', onTime: 1, dated: 2, late: 0 },
      { userId: null, onTime: 0, dated: 0, late: 1 },
    ]);
  });
});
