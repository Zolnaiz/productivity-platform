// Job grades and employee levels (jobs.ts).
import { cleanFactors, cleanLevels, cleanQLevel, compareInFamily, gradeBand, gradeScore } from './jobs';

describe('job grade', () => {
  const plan = { knowledge: 4, complexity: 3, scope: 4, authority: 3, experience: 3, impact: 4 };

  it('scores the six weighted factors as PLAN_V2 M5 works its example: 3.55, band G4', () => {
    expect(gradeScore(plan)).toBe(3.55);
    expect(gradeBand(3.55)).toBe('G4');
  });

  it('bands from G1 to G5', () => {
    expect(gradeBand(1)).toBe('G1');
    expect(gradeBand(1.49)).toBe('G1');
    expect(gradeBand(2.5)).toBe('G3');
    expect(gradeBand(5)).toBe('G5');
  });

  it('needs all six factors, each 1-5', () => {
    expect(cleanFactors({ ...plan, impact: '5' })).toMatchObject({ impact: 5 });
    expect(cleanFactors({ ...plan, impact: 6 })).toBeNull();
    const { impact: _missing, ...five } = plan;
    expect(cleanFactors(five)).toBeNull();
  });

  it('compares a position with the scored positions of its family, highest first', () => {
    const rows = [
      { position: 'Junior welder', jobFamily: 'Welding', gradeScore: 2.1 },
      { position: 'Senior welder', jobFamily: ' welding ', gradeScore: 3.8 },
      { position: 'New welder', jobFamily: 'Welding', gradeScore: null },
      { position: 'Driver', jobFamily: 'Logistics', gradeScore: 2 },
    ];
    expect(compareInFamily(rows, 'Welding').map((row) => row.position)).toEqual(['Senior welder', 'Junior welder']);
    expect(compareInFamily(rows, '')).toEqual([]);
  });
});

describe('employee levels Q1-Q5', () => {
  it('always five levels in order, with defaults for what is missing', () => {
    const levels = cleanLevels([{ level: 3, title: 'Specialist', duties: '  Runs a line  ' }, { level: 9, title: 'x' }]);
    expect(levels.map((row) => row.level)).toEqual([1, 2, 3, 4, 5]);
    expect(levels[2]).toMatchObject({ title: 'Specialist', duties: 'Runs a line' });
    expect(levels[0].title).toBe('Q1');
  });

  it('a person’s level is 1-5 or not set', () => {
    expect(cleanQLevel('3')).toBe(3);
    expect(cleanQLevel(0)).toBeNull();
    expect(cleanQLevel(null)).toBeNull();
  });
});
