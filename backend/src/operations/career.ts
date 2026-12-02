/**
 * Career (PLAN_V2 M7): a person chooses the position they aim for - up the Q ladder or across to another family -
 * and sees each of its requirements as met or not. When all are met, a promotion request opens (approvals.ts
 * type promotion); approved, the person takes the position.
 *
 *   requirements of a position:  its skills at their levels (M4) · a Q level at least (M5) · years in the organisation
 *                                · the last approved review's rating at least (M6)
 *
 * Training and certificates (M8) join this list when M8 exists. Pure functions; CareerService loads; career.spec.ts.
 */
import { gapsFor, Requirement } from './skills';

export type CareerItemKind = 'skill' | 'q_level' | 'years' | 'rating';

export interface CareerItem {
  kind: CareerItemKind;
  /** The skill's name for a skill; empty otherwise. */
  name: string;
  required: number;
  current: number;
  met: boolean;
}

export interface CareerTarget {
  requirements: Requirement[];
  minQLevel?: number | null;
  minYears?: number | null;
  minRating?: number | null;
}

export interface CareerPerson {
  skills: Requirement[];
  qLevel?: number | null;
  /** Whole years since the person started (hired_on, else their account). */
  years: number;
  /** The final rating of their last approved review, if any. */
  lastRating?: number | null;
}

/** Whole years between two days, YYYY-MM-DD. */
export const yearsBetween = (from: string, to: string) => {
  const [fy, fm, fd] = from.slice(0, 10).split('-').map(Number);
  const [ty, tm, td] = to.slice(0, 10).split('-').map(Number);
  return Math.max(0, ty - fy - (tm < fm || (tm === fm && td < fd) ? 1 : 0));
};

/** Every requirement of the target with what the person has, skills first. */
export const careerChecklist = (target: CareerTarget, person: CareerPerson): CareerItem[] => {
  const shortOf = new Map(gapsFor(person.skills, target.requirements).map((gap) => [gap.name.toLowerCase(), gap]));
  const has = new Map(person.skills.map((skill) => [skill.name.toLowerCase(), skill.level]));
  const items: CareerItem[] = target.requirements.map((requirement) => ({
    kind: 'skill',
    name: requirement.name,
    required: requirement.level,
    current: has.get(requirement.name.toLowerCase()) ?? 0,
    met: !shortOf.has(requirement.name.toLowerCase()),
  }));
  const add = (kind: CareerItemKind, required: number | null | undefined, current: number | null | undefined) => {
    if (!required) return;
    items.push({ kind, name: '', required, current: current ?? 0, met: (current ?? 0) >= required });
  };
  add('q_level', target.minQLevel, person.qLevel);
  add('years', target.minYears, person.years);
  add('rating', target.minRating, person.lastRating);
  return items;
};

/** Whether the request may be sent: there is something to meet, and all of it is met. */
export const readyToApply = (items: CareerItem[]) => items.length > 0 && items.every((item) => item.met);

/** The extra requirements of a position as stored: whole numbers in range, or null. */
export const cleanCareerLimits = (input: Record<string, unknown> | null | undefined) => {
  const whole = (value: unknown, min: number, max: number) => {
    if (value === null || value === undefined || value === '') return null;
    const number = Math.round(Number(value));
    return number >= min && number <= max ? number : null;
  };
  return {
    minQLevel: whole(input?.minQLevel, 1, 5),
    minYears: whole(input?.minYears, 0, 50),
    minRating: whole(input?.minRating, 1, 5),
  };
};
