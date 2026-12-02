// Pay structure (pay.ts): bands are checked, and a person sees only the ones that apply to them.
import { bandsFor, cleanBand, PayBand, sortBands } from './pay';

describe('pay bands', () => {
  it('keeps a known key and min ≤ mid ≤ max, with optional parts', () => {
    expect(cleanBand({ kind: 'q', key: 'q3', min: 1500000, mid: 1800000, max: 2200000, components: { base: 1500000, skill: '' } })).toEqual({
      kind: 'q',
      key: 'Q3',
      min: 1500000,
      mid: 1800000,
      max: 2200000,
      components: { base: 1500000 },
    });
    expect(cleanBand({ kind: 'q', key: 'Q6', min: 1, mid: 2, max: 3 })).toEqual({ invalid: 'key' });
    expect(cleanBand({ kind: 'grade', key: 'G2', min: 3, mid: 2, max: 4 })).toEqual({ invalid: 'range' });
    expect(cleanBand({ kind: 'grade', key: 'G2', min: 1, mid: 2, max: 3, components: { other: -5 } })).toEqual({ invalid: 'components' });
    expect(cleanBand({ kind: 'salary', key: 'Q1' })).toEqual({ invalid: 'kind' });
  });

  it('a person sees only their level’s and their position’s grade band', () => {
    const band = (kind: 'q' | 'grade', key: string): PayBand => ({ kind, key, min: 1, mid: 2, max: 3, components: {} });
    const all = [band('q', 'Q2'), band('q', 'Q3'), band('grade', 'G4'), band('grade', 'G1')];
    expect(bandsFor(all, { qLevel: 3, gradeBand: 'G4' }).map((b) => b.key)).toEqual(['Q3', 'G4']);
    expect(bandsFor(all, { qLevel: null, gradeBand: null })).toEqual([]);
    expect(sortBands(all).map((b) => b.key)).toEqual(['Q2', 'Q3', 'G1', 'G4']);
  });
});
