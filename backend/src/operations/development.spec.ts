// Development (development.ts): IDP goals and their 70-20-10 mix, credit rules, balance, caps, awards.
import {
  cleanGoal,
  creditBalance,
  creditRulesFrom,
  DEFAULT_CREDIT_RULES,
  learningMix,
  onTimeMonth,
  suggestGoals,
  underCap,
  workingDays,
  yearsWorked,
} from './development';
import { DevelopmentService } from './development.service';

describe('IDP', () => {
  it('suggests one goal of each kind for every gap, and measures the mix against 70-20-10', () => {
    const goals = suggestGoals([{ name: 'Welding', required: 4, current: 2, gap: 2 }]);
    expect(goals.map((g) => g.kind)).toEqual(['experience', 'social', 'formal']);
    expect(goals[0]).toMatchObject({ skill: 'Welding', currentLevel: 2, targetLevel: 4 });
    expect(learningMix([...Array(7).fill({ kind: 'experience' }), ...Array(2).fill({ kind: 'social' }), { kind: 'formal' }])).toEqual({
      experience: 70,
      social: 20,
      formal: 10,
    });
    expect(learningMix([])).toEqual({ experience: 0, social: 0, formal: 0 });
  });

  it('a goal raises a skill to a higher level by one kind of learning', () => {
    expect(cleanGoal({ skill: 'Welding', kind: 'formal', currentLevel: 2, targetLevel: 4 })).toMatchObject({ kind: 'formal', dueDate: null });
    expect(cleanGoal({ skill: 'Welding', kind: 'formal', currentLevel: 4, targetLevel: 4 })).toEqual({ invalid: 'targetLevel' });
    expect(cleanGoal({ skill: 'Welding', kind: 'course' })).toEqual({ invalid: 'kind' });
    expect(cleanGoal({ kind: 'formal', targetLevel: 3 })).toEqual({ invalid: 'skill' });
  });

  it('refuses a due day that is not on the calendar, rather than failing to store it', () => {
    const goal = { skill: 'Welding', kind: 'formal', targetLevel: 3 };
    expect(cleanGoal({ ...goal, dueDate: '2026-02-28' })).toMatchObject({ dueDate: '2026-02-28' });
    expect(cleanGoal({ ...goal, dueDate: '2026-02-31' })).toEqual({ invalid: 'dueDate' });
  });
});

describe('credits', () => {
  it('reads the organisation’s points, keeping the defaults for anything unreadable', () => {
    expect(creditRulesFrom(undefined)).toEqual(DEFAULT_CREDIT_RULES);
    expect(creditRulesFrom({ credits: { idea: 50, years: -1 } })).toMatchObject({ idea: 50, years: 100 });
  });

  it('the balance is live earnings less what was used, never below zero', () => {
    const lines = [
      { amount: 100, reason: 'years', on: '2024-01-10' },
      { amount: 30, reason: 'idea', on: '2026-10-01' },
      { amount: -50, reason: 'spend', on: '2026-10-05' },
    ];
    // The 2024 years award expired after 24 months.
    expect(creditBalance(lines, '2026-11-27', 24)).toEqual({ earned: 130, used: 50, expired: 100, available: 0 });
    expect(creditBalance(lines, '2025-06-01', 24).available).toBe(80);
  });

  it('a month’s earnings are capped', () => {
    const lines = [{ amount: 180, reason: 'grant', on: '2026-11-03' }];
    expect(underCap(lines, '2026-11', 30, 200)).toBe(20);
    expect(underCap(lines, '2026-12', 30, 200)).toBe(30);
  });

  it('the on-time month, the working days of a month, and the years of work', () => {
    expect(onTimeMonth(20, 19, 0)).toBe(true);
    expect(onTimeMonth(20, 18, 0)).toBe(false);
    expect(onTimeMonth(20, 20, 1)).toBe(false);
    expect(onTimeMonth(0, 0, 0)).toBe(false);
    expect(workingDays('2026-11')).toHaveLength(21);
    expect(yearsWorked('2024-11-27', '2026-11-27')).toEqual([1, 2]);
    expect(yearsWorked('2024-11-28', '2026-11-27')).toEqual([1]);
  });
});

describe('DevelopmentService.grant', () => {
  it('leaves an administrator’s own credits to another administrator', async () => {
    // Credits are spent through requests, so a grant to oneself is money to oneself.
    const repository = () => ({ findOne: jest.fn(), save: jest.fn(), create: jest.fn((value: unknown) => value), find: jest.fn() });
    const repositories = Array.from({ length: 9 }, repository);
    const service = new (DevelopmentService as any)(...repositories) as DevelopmentService;
    const admin = { id: 'a1', role: 'organization_admin', organizationId: 'org-1' };

    await expect(service.grant('a1', { amount: 500 }, admin)).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'SELF_REVIEW' }),
    });
    expect(repositories[1].save).not.toHaveBeenCalled();
  });
});

describe('DevelopmentService.awardNow', () => {
  afterEach(() => jest.useRealTimers());

  it('defaults to this month on the organization clock, not UTC', async () => {
    // 04:00 on 1 October in Ulaanbaatar is still 30 September in UTC.
    jest.useFakeTimers({ now: new Date('2026-09-30T20:00:00Z') });
    const service = new (DevelopmentService as any)() as DevelopmentService;
    const award = jest.spyOn(service, 'award').mockResolvedValue({ month: '', awarded: 0 });

    await service.awardNow(undefined, { id: 'a1', role: 'organization_admin', organizationId: 'org-1' });

    expect(award).toHaveBeenCalledWith('org-1', '2026-10');
  });
});
