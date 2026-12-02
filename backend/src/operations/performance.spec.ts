// Performance (performance.ts): achievement by method, the period score and rating, KPIs, reviews, 360°.
import {
  achievement,
  cleanKpi,
  feedbackForPerson,
  isPeriod,
  nextStage,
  periodDays,
  periodScore,
  ratingFor,
  reviewStepRefusal,
  weightsComplete,
} from './performance';

describe('achievement by method', () => {
  it('higher is better, lower is better, both capped at 150%', () => {
    expect(achievement({ method: 'higher', target: 20, weight: 50 }, 18)).toBe(90);
    expect(achievement({ method: 'higher', target: 10, weight: 50 }, 30)).toBe(150);
    expect(achievement({ method: 'lower', target: 3, weight: 50 }, 4)).toBe(75);
    expect(achievement({ method: 'lower', target: 3, weight: 50 }, 0)).toBe(150);
    expect(achievement({ method: 'higher', target: 10, weight: 50 }, null)).toBeNull();
  });

  it('a range is 100 inside and falls off outside; milestones and ratings', () => {
    const range = { method: 'range', rangeMin: 90, rangeMax: 100, weight: 20 };
    expect(achievement(range, 95)).toBe(100);
    expect(achievement(range, 85)).toBe(50);
    expect(achievement({ method: 'milestone', weight: 20, milestones: [{ title: 'a', done: true }, { title: 'b', done: false }] }, null)).toBe(50);
    expect(achievement({ method: 'rating', weight: 20 }, 4)).toBe(80);
  });
});

describe('the period', () => {
  it('weights the measured KPIs only, and suggests a rating', () => {
    const score = periodScore([
      { weight: 50, achievement: 90 },
      { weight: 30, achievement: 120 },
      { weight: 20, achievement: null },
    ]);
    expect(score).toBe(101.3);
    expect(ratingFor(score)).toBe(3);
    expect(ratingFor(125)).toBe(5);
    expect(ratingFor(60)).toBe(1);
    expect(periodScore([])).toBeNull();
    expect(weightsComplete([{ weight: 60 }, { weight: 40 }])).toBe(true);
  });

  it('periods are months, quarters or years', () => {
    expect(isPeriod('2026-11')).toBe(true);
    expect(isPeriod('2026-Q4')).toBe(true);
    expect(isPeriod('2026')).toBe(true);
    expect(isPeriod('2026-13')).toBe(false);
    expect(periodDays('2026-Q4')).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(periodDays('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});

describe('a KPI', () => {
  const base = { title: 'Tasks on time', method: 'higher', period: '2026-11', weight: 40, target: 90 };
  it('is kept with what its method needs, and refused without it', () => {
    expect(cleanKpi(base)).toMatchObject({ title: 'Tasks on time', target: 90, source: 'manual' });
    expect(cleanKpi({ ...base, target: null })).toEqual({ invalid: 'target' });
    expect(cleanKpi({ ...base, method: 'range' })).toEqual({ invalid: 'range' });
    expect(cleanKpi({ ...base, method: 'milestone' })).toEqual({ invalid: 'milestones' });
    expect(cleanKpi({ ...base, period: 'November' })).toEqual({ invalid: 'period' });
    expect(cleanKpi({ ...base, weight: 120 })).toEqual({ invalid: 'weight' });
  });
});

describe('a review', () => {
  const actor = (id: string, isManager = false, isHr = false) => ({ id, isManager, isHr });
  it('moves self → manager → hr → approved, each step by its own person, never one’s own past "self"', () => {
    expect(reviewStepRefusal({ userId: 'u', stage: 'self' }, actor('u'))).toBeNull();
    expect(reviewStepRefusal({ userId: 'u', stage: 'self' }, actor('m', true))).toBe('not_yours');
    expect(reviewStepRefusal({ userId: 'u', stage: 'manager' }, actor('m', true))).toBeNull();
    expect(reviewStepRefusal({ userId: 'm', stage: 'manager' }, actor('m', true))).toBe('self_review');
    expect(reviewStepRefusal({ userId: 'u', stage: 'hr' }, actor('m', true))).toBe('not_yours');
    expect(reviewStepRefusal({ userId: 'u', stage: 'hr' }, actor('h', true, true))).toBeNull();
    expect(nextStage('self')).toBe('manager');
    expect(nextStage('hr')).toBe('approved');
  });

  it('colleagues’ 360° words show without names, and only from three answers', () => {
    const two = [{ relation: 'peer', fromUserId: 'a', text: 'x' }, { relation: 'peer', fromUserId: 'b', text: 'y' }, { relation: 'manager', fromUserId: 'm', text: 'z' }];
    expect(feedbackForPerson(two)).toMatchObject({ peers: [], peersWaiting: 2, manager: [{ fromUserId: 'm' }] });
    const three = feedbackForPerson([...two, { relation: 'peer', fromUserId: 'c', text: 'w' }]);
    expect(three.peers).toHaveLength(3);
    expect(three.peers[0]).not.toHaveProperty('fromUserId');
  });
});
