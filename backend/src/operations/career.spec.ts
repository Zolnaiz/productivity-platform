// Career (career.ts): the checklist against a target position, and when a promotion request may be sent.
import { careerChecklist, cleanCareerLimits, cleanRequiredCertificates, MAX_REQUIRED_CERTIFICATES, readyToApply, yearsBetween } from './career';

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

  it('asks for certificates by name, held and not ended; one ending soon still counts', () => {
    const wanted = { requirements: [], requiredCertificates: ['Forklift', 'First aid', 'Crane'] };
    const items = careerChecklist(wanted, {
      skills: [],
      years: 0,
      today: '2026-12-02',
      certificates: [
        { name: 'forklift ', expiresOn: '2026-12-20' },
        { name: 'First aid', expiresOn: '2026-05-01' },
      ],
    });
    expect(items).toEqual([
      { kind: 'certificate', name: 'Forklift', required: 1, current: 1, met: true },
      { kind: 'certificate', name: 'First aid', required: 1, current: 0, met: false },
      { kind: 'certificate', name: 'Crane', required: 1, current: 0, met: false },
    ]);
    // A certificate without an end date always holds.
    const lasting = careerChecklist({ requirements: [], requiredCertificates: ['Crane'] }, { skills: [], years: 0, certificates: [{ name: 'Crane', expiresOn: null }] });
    expect(readyToApply(lasting)).toBe(true);
  });

  it('asks for trainings finished and verified, by what was done or the skill trained', () => {
    const wanted = { requirements: [], requiredTrainings: ['Crane course', 'Rigging', 'First aid'] };
    const goals = [
      { kind: 'formal', status: 'done', verifiedAt: '2026-11-01', action: 'crane course', skill: 'Lifting' },
      { kind: 'formal', status: 'done', verifiedAt: '2026-11-02', action: 'Week at the depot', skill: 'Rigging' },
      // Not verified, not finished, or not a training: none counts.
      { kind: 'formal', status: 'done', verifiedAt: null, action: 'First aid', skill: '' },
      { kind: 'formal', status: 'in_progress', verifiedAt: '2026-11-03', action: 'First aid', skill: '' },
      { kind: 'experience', status: 'done', verifiedAt: '2026-11-03', action: 'First aid', skill: '' },
    ];
    expect(careerChecklist(wanted, { skills: [], years: 0, goals }).map((item) => [item.kind, item.name, item.met])).toEqual([
      ['training', 'Crane course', true],
      ['training', 'Rigging', true],
      ['training', 'First aid', false],
    ]);
  });

  it('stores the certificates asked for once each, trimmed, and only so many', () => {
    expect(cleanRequiredCertificates([' Forklift ', 'forklift', '', 7, 'Crane'])).toEqual(['Forklift', 'Crane']);
    expect(cleanRequiredCertificates('Forklift')).toEqual([]);
    expect(cleanRequiredCertificates(Array.from({ length: 15 }, (_, n) => `C${n}`))).toHaveLength(MAX_REQUIRED_CERTIFICATES);
  });

  it('counts whole years, and keeps limits in range', () => {
    expect(yearsBetween('2023-12-01', '2026-11-30')).toBe(2);
    expect(yearsBetween('2023-11-30', '2026-11-30')).toBe(3);
    expect(cleanCareerLimits({ minQLevel: '4', minYears: 99, minRating: '' })).toEqual({ minQLevel: 4, minYears: null, minRating: null });
  });
});
