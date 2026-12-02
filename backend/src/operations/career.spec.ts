// Career (career.ts): the checklist against a target position, and when a promotion request may be sent.
import { careerChecklist, cleanCareerLimits, readyToApply, yearsBetween } from './career';

describe('career', () => {
  const target = {
    requirements: [{ name: 'Welding', level: 4 }, { name: 'Safety', level: 3 }],
    minQLevel: 3,
    minYears: 2,
    minRating: 3,
  };

  it('lists every requirement with what the person has', () => {
    const items = careerChecklist(target, { skills: [{ name: 'welding', level: 4 }], qLevel: 2, years: 3, lastRating: 4 });
    expect(items).toEqual([
      { kind: 'skill', name: 'Welding', required: 4, current: 4, met: true },
      { kind: 'skill', name: 'Safety', required: 3, current: 0, met: false },
      { kind: 'q_level', name: '', required: 3, current: 2, met: false },
      { kind: 'years', name: '', required: 2, current: 3, met: true },
      { kind: 'rating', name: '', required: 3, current: 4, met: true },
    ]);
    expect(readyToApply(items)).toBe(false);
  });

  it('opens the request only when everything is met, and never for a target that asks nothing', () => {
    const all = careerChecklist(target, { skills: [{ name: 'Welding', level: 5 }, { name: 'Safety', level: 3 }], qLevel: 3, years: 2, lastRating: 3 });
    expect(readyToApply(all)).toBe(true);
    expect(readyToApply(careerChecklist({ requirements: [] }, { skills: [], years: 0 }))).toBe(false);
    // No review yet: a rating requirement is not met.
    expect(careerChecklist({ requirements: [], minRating: 3 }, { skills: [], years: 0, lastRating: null })[0].met).toBe(false);
  });

  it('counts whole years, and keeps limits in range', () => {
    expect(yearsBetween('2023-12-01', '2026-11-30')).toBe(2);
    expect(yearsBetween('2023-11-30', '2026-11-30')).toBe(3);
    expect(cleanCareerLimits({ minQLevel: '4', minYears: 99, minRating: '' })).toEqual({ minQLevel: 4, minYears: null, minRating: null });
  });
});
