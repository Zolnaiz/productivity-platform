/**
 * Development (PLAN_V2 M8): the individual development plan (IDP) and development credits.
 *
 * IDP  each goal closes one skill gap (M4): from the current level to the target, by one kind of learning in the
 *      70-20-10 mix (70 experience on the job, 20 learning from others, 10 formal training), with a date, the manager
 *      who checks it, and the outcome once done. A formal goal done and verified also earns credits.
 *
 * Credits  an internal reward, not money (PLAN_V2 M8): earned from the system's own records, once each (a key per
 *      reason and period makes a second award impossible), spent on development by request through the approval
 *      matrix (approvals.ts credit_spend). Every change is a ledger line; a line can be reversed by another line,
 *      never edited. Earnings expire after VALIDITY_MONTHS; a month's earnings are capped.
 *
 *   default rules (the organisation may change the points):
 *     year of work 100 · on-time month (K1 ≥ 95 %, nothing late) 20 · a full month of daily logs 10
 *     · an idea put in place 30 · a formal IDP goal done and verified 15
 *
 * Pure functions; DevelopmentService loads, awards and saves; development.spec.ts states the rules.
 */
import { Gap } from './skills';
import { isCalendarDay } from '../shared/dates/calendar-day';

export type LearningKind = 'experience' | 'social' | 'formal';
export const LEARNING_KINDS: LearningKind[] = ['experience', 'social', 'formal'];
export type GoalStatus = 'planned' | 'in_progress' | 'done';

/** The mix the plan aims for, in percent. */
export const TARGET_MIX: Record<LearningKind, number> = { experience: 70, social: 20, formal: 10 };

/** The plan's goals by kind of learning, in percent of the goals, to compare with 70-20-10. */
export const learningMix = (goals: Array<{ kind: string }>) => {
  const counts = Object.fromEntries(LEARNING_KINDS.map((kind) => [kind, goals.filter((goal) => goal.kind === kind).length])) as Record<LearningKind, number>;
  const total = goals.length;
  return Object.fromEntries(LEARNING_KINDS.map((kind) => [kind, total ? Math.round((counts[kind] / total) * 100) : 0])) as Record<LearningKind, number>;
};

/**
 * Goals suggested from a person's gaps: for each skill short of its target, one goal of each kind of learning, so
 * the person and their manager start from a 70-20-10 plan and change it as they like. The biggest gap first.
 */
export const suggestGoals = (gaps: Gap[]) =>
  gaps.flatMap((gap) =>
    LEARNING_KINDS.map((kind) => ({ skill: gap.name, currentLevel: gap.current, targetLevel: gap.required, kind })),
  );

/** A goal as stored, or the field that is wrong. */
export const cleanGoal = (input: Record<string, unknown> | null | undefined) => {
  const skill = typeof input?.skill === 'string' ? input.skill.trim().slice(0, 60) : '';
  if (!skill) return { invalid: 'skill' } as const;
  const kind = LEARNING_KINDS.includes(input?.kind as LearningKind) ? (input!.kind as LearningKind) : null;
  if (!kind) return { invalid: 'kind' } as const;
  const level = (value: unknown) => {
    const number = Math.round(Number(value));
    return number >= 0 && number <= 5 ? number : null;
  };
  const currentLevel = level(input?.currentLevel ?? 0);
  const targetLevel = level(input?.targetLevel);
  if (currentLevel === null || targetLevel === null || targetLevel < 1 || targetLevel <= currentLevel) return { invalid: 'targetLevel' } as const;
  const due = input?.dueDate;
  if (due !== undefined && due !== null && due !== '' && !isCalendarDay(due)) return { invalid: 'dueDate' } as const;
  return {
    skill,
    kind,
    currentLevel,
    targetLevel,
    action: typeof input?.action === 'string' ? input.action.trim().slice(0, 500) : '',
    dueDate: typeof due === 'string' && due ? due : null,
  };
};

// ── Credits ────────────────────────────────────────────────────────────────

export type CreditReason = 'years' | 'on_time_month' | 'logs_month' | 'idea' | 'training' | 'spend' | 'reversal' | 'grant';

export interface CreditRules {
  years: number;
  onTimeMonth: number;
  logsMonth: number;
  idea: number;
  training: number;
  /** Earned in one calendar month, at most. */
  monthlyCap: number;
  validityMonths: number;
}

export const DEFAULT_CREDIT_RULES: CreditRules = { years: 100, onTimeMonth: 20, logsMonth: 10, idea: 30, training: 15, monthlyCap: 200, validityMonths: 24 };

/** The organisation's rules (organization.settings.credits), each a sensible whole number or the default. */
export const creditRulesFrom = (settings: Record<string, unknown> | null | undefined): CreditRules => {
  const raw = (settings?.credits ?? {}) as Record<string, unknown>;
  const whole = (key: keyof CreditRules, max: number) => {
    const value = Math.round(Number(raw[key]));
    return Number.isFinite(value) && value >= 0 && value <= max ? value : DEFAULT_CREDIT_RULES[key];
  };
  return {
    years: whole('years', 10000),
    onTimeMonth: whole('onTimeMonth', 10000),
    logsMonth: whole('logsMonth', 10000),
    idea: whole('idea', 10000),
    training: whole('training', 10000),
    monthlyCap: whole('monthlyCap', 100000),
    validityMonths: whole('validityMonths', 120) || DEFAULT_CREDIT_RULES.validityMonths,
  };
};

export interface CreditLine {
  amount: number;
  reason: string;
  /** When it was earned or spent, YYYY-MM-DD. */
  on: string;
}

const addMonths = (day: string, months: number) => {
  const [y, m, d] = day.split('-').map(Number);
  const at = new Date(Date.UTC(y, m - 1 + months, d));
  return at.toISOString().slice(0, 10);
};

/**
 * The balance: everything spent and reversed, against what was earned and has not expired. Never below zero - an
 * earning that expired after being spent does not put anybody in debt.
 */
export const creditBalance = (lines: CreditLine[], today: string, validityMonths: number) => {
  const earned = lines.filter((line) => line.amount > 0);
  const live = earned.filter((line) => addMonths(line.on, validityMonths) > today).reduce((sum, line) => sum + line.amount, 0);
  const used = lines.filter((line) => line.amount < 0).reduce((sum, line) => sum - line.amount, 0);
  return {
    earned: earned.reduce((sum, line) => sum + line.amount, 0),
    used,
    expired: earned.reduce((sum, line) => sum + line.amount, 0) - live,
    available: Math.max(0, live - used),
  };
};

/** How much of `amount` may still be earned in that month under the cap. */
export const underCap = (lines: CreditLine[], month: string, amount: number, cap: number) => {
  const earnedThisMonth = lines.filter((line) => line.amount > 0 && line.on.slice(0, 7) === month).reduce((sum, line) => sum + line.amount, 0);
  return Math.max(0, Math.min(amount, cap - earnedThisMonth));
};

/** A month earns the on-time award when its finished work was at least 95 % on time and nothing is late at its end. */
export const onTimeMonth = (finishedWithDue: number, finishedOnTime: number, lateAtEnd: number) =>
  finishedWithDue > 0 && finishedOnTime / finishedWithDue >= 0.95 && lateAtEnd === 0;

/** A month of daily logs is full when every working day (Monday-Friday) of it has a log. */
export const workingDays = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  const days: string[] = [];
  for (let d = 1; d <= new Date(Date.UTC(y, m, 0)).getUTCDate(); d += 1) {
    const at = new Date(Date.UTC(y, m - 1, d));
    if (at.getUTCDay() >= 1 && at.getUTCDay() <= 5) days.push(at.toISOString().slice(0, 10));
  }
  return days;
};

/** Anniversaries of `start` that fell on or before `today`, each a whole year of work. */
export const yearsWorked = (start: string, today: string) => {
  const years: number[] = [];
  for (let n = 1; addMonths(start, 12 * n) <= today; n += 1) years.push(n);
  return years;
};
