// HR analytics (hr-analytics.ts): counts and averages, with small groups hidden.
import { creditUse, gradeStructure, kpiByDepartment, levelDistribution, retention } from './hr-analytics';
import { toCsv } from '../shared/csv/csv';

describe('HR analytics', () => {
  it('counts people per level and positions per approved grade', () => {
    expect(levelDistribution([1, 3, 3, null, 9])).toEqual({ Q1: 1, Q2: 0, Q3: 2, Q4: 0, Q5: 0, none: 2 });
    expect(gradeStructure([{ gradeBand: 'G4', gradeStatus: 'approved' }, { gradeBand: 'G2', gradeStatus: 'proposed' }])).toMatchObject({ G4: 1, ungraded: 1 });
  });

  it('averages KPI scores per department only from three people', () => {
    const rows = kpiByDepartment([
      { departmentId: 'it', departmentName: 'IT', score: 90 },
      { departmentId: 'it', departmentName: 'IT', score: 110 },
      { departmentId: 'it', departmentName: 'IT', score: 100 },
      { departmentId: 'ops', departmentName: 'Ops', score: 80 },
      { departmentId: 'ops', departmentName: 'Ops', score: null },
    ]);
    expect(rows).toEqual([
      { departmentId: 'it', name: 'IT', people: 3, average: 100 },
      { departmentId: 'ops', name: 'Ops', people: 1, average: null },
    ]);
  });

  it('retention: who was there at the start and stayed, and who joined', () => {
    const people = [
      { joinedOn: '2025-01-01', active: true },
      { joinedOn: '2025-03-01', active: false, leftOn: '2026-05-01' },
      { joinedOn: '2026-02-01', active: true },
    ];
    expect(retention(people, '2026-01-01', '2026-12-31')).toEqual({ atStart: 2, stayed: 1, rate: 50, joined: 1 });
  });

  it('credit use, and a CSV with quoted cells', () => {
    expect(creditUse([
      { userId: 'a', amount: 30, reason: 'idea' },
      { userId: 'a', amount: -10, reason: 'spend' },
      { userId: 'b', amount: -5, reason: 'reversal' },
    ])).toEqual({ earned: 30, spent: 10, spenders: 1 });
    expect(toCsv(['a', 'b'], [['x "y"', 1]])).toBe('"a","b"\n"x ""y""","1"');
    // A department named like a formula stays text in the spreadsheet; numbers stay numbers.
    expect(toCsv(['name', 'value'], [['=cmd()', -2], ['-3.5', '@x']])).toBe(`"name","value"\n"'=cmd()","-2"\n"-3.5","'@x"`);
  });
});
