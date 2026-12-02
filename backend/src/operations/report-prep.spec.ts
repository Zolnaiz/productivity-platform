/** Unit tests for report-prep.ts: K5, the time a monthly report takes to prepare. */
import { MAX_PREP_MINUTES, prepRefusal, summarizePrep } from './report-prep';

describe('report-prep', () => {
  it('refuses a bad month, method, time or note and accepts a good one', () => {
    const good = { period: '2026-11', method: 'manual', minutes: 180, note: 'Excel' };
    expect(prepRefusal(good)).toBeNull();
    expect(prepRefusal({ ...good, note: undefined })).toBeNull();
    expect(prepRefusal({ ...good, period: '2026-13' })).toBe('period');
    expect(prepRefusal({ ...good, period: '2026-1' })).toBe('period');
    expect(prepRefusal({ ...good, method: 'guess' })).toBe('method');
    expect(prepRefusal({ ...good, minutes: 0 })).toBe('minutes');
    expect(prepRefusal({ ...good, minutes: 12.5 })).toBe('minutes');
    expect(prepRefusal({ ...good, minutes: '60' })).toBe('minutes');
    expect(prepRefusal({ ...good, minutes: MAX_PREP_MINUTES + 1 })).toBe('minutes');
    expect(prepRefusal({ ...good, note: 'x'.repeat(201) })).toBe('note');
  });

  it('gives each method its mean and median, and the reduction once both are timed', () => {
    const summary = summarizePrep([
      { period: '2026-10', method: 'manual', minutes: 240 },
      { period: '2026-10', method: 'manual', minutes: 180 },
      { period: '2026-11', method: 'system', minutes: 45 },
      { period: '2026-11', method: 'system', minutes: 30 },
      { period: '2026-11', method: 'system', minutes: 60 },
    ]);
    expect(summary.manual).toEqual({ count: 2, mean: 210, median: 210 });
    expect(summary.system).toEqual({ count: 3, mean: 45, median: 45 });
    // (210 − 45) / 210 = 78.57…%
    expect(summary.reduction).toBe(78.6);
  });

  it('has no reduction until both methods have a time', () => {
    expect(summarizePrep([]).reduction).toBeNull();
    expect(summarizePrep([]).manual).toEqual({ count: 0, mean: null, median: null });
    expect(summarizePrep([{ period: '2026-11', method: 'system', minutes: 40 }]).reduction).toBeNull();
    expect(summarizePrep([{ period: '2026-10', method: 'manual', minutes: 200 }]).reduction).toBeNull();
  });
});
