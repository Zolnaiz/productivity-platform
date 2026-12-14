/**
 * Career (PLAN_V2 M7): a person chooses the position they aim for - up the Q ladder or across to another family -
 * and sees each of its requirements as met or not. When all are met, a promotion request opens (approvals.ts
 * type promotion); approved, the person takes the position.
 *
 *   requirements of a position:  its skills at their levels (M4) · certificates held and not ended (M4,
 *                                credentials.ts) · trainings finished and verified (M8, a formal development goal
 *                                of that name) · a Q level at least (M5) · years in the organisation · the last
 *                                approved review's rating at least (M6)
 *
 * Pure functions; CareerService loads; career.spec.ts.
 */
import { certificateStatus } from './credentials';
import { gapsFor, Requirement } from './skills';
import { todayIn } from './task-completion';

export type CareerItemKind = 'skill' | 'certificate' | 'training' | 'q_level' | 'years' | 'rating';

/** At most this many certificates (or trainings) a position can ask for, each name at most CERTIFICATE_NAME_MAX characters. */
export const MAX_REQUIRED_CERTIFICATES = 10;
const CERTIFICATE_NAME_MAX = 120;

export interface CareerItem {
  kind: CareerItemKind;
  /** The skill's or the certificate's name; empty otherwise. A certificate counts 1 when held, 0 when not. */
  name: string;
  required: number;
  current: number;
  met: boolean;
}

export interface CareerTarget {
  requirements: Requirement[];
  /** Names of the certificates a person must hold, still in force. */
  requiredCertificates?: string[] | null;
  /** Names of the trainings a person must have finished, verified. */
  requiredTrainings?: string[] | null;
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
  /** The certificates on their profile (credentials.ts), and the day they are read against. */
  certificates?: Array<{ name: string; expiresOn: string | null }> | null;
  today?: string;
  /** Their development goals (development.ts): a formal one, done and verified, is a training finished. */
  goals?: Array<{ kind: string; status: string; verifiedAt?: Date | string | null; action: string; skill: string }> | null;
}

/** The trainings a person has finished: formal goals done and verified, by what was done and by the skill trained. */
export const trainingsDone = (goals: CareerPerson['goals']) =>
  new Set(
    (goals ?? [])
      .filter((goal) => goal.kind === 'formal' && goal.status === 'done' && !!goal.verifiedAt)
      .flatMap((goal) => [goal.action, goal.skill])
      .filter((name) => typeof name === 'string' && name.trim())
      .map((name) => name.trim().toLowerCase()),
  );

const nameKey = (name: string) => name.trim().toLowerCase();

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
  // A certificate counts when one of that name is held and has not ended; one ending soon still counts.
  const today = person.today ?? todayIn();
  const inForce = new Set(
    (person.certificates ?? []).filter((held) => certificateStatus(held, today) !== 'expired').map((held) => nameKey(held.name)),
  );
  for (const name of target.requiredCertificates ?? []) {
    const held = inForce.has(nameKey(name));
    items.push({ kind: 'certificate', name, required: 1, current: held ? 1 : 0, met: held });
  }
  // A training counts once finished and verified by a manager; one only planned or unverified does not.
  const trained = trainingsDone(person.goals);
  for (const name of target.requiredTrainings ?? []) {
    const done = trained.has(nameKey(name));
    items.push({ kind: 'training', name, required: 1, current: done ? 1 : 0, met: done });
  }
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

/** The certificates a position asks for as stored: trimmed names, each once, at most MAX_REQUIRED_CERTIFICATES. */
export const cleanRequiredCertificates = (input: unknown): string[] => {
  if (!Array.isArray(input)) return [];
  const names = new Map<string, string>();
  for (const value of input) {
    const name = typeof value === 'string' ? value.trim().slice(0, CERTIFICATE_NAME_MAX) : '';
    if (name && !names.has(nameKey(name))) names.set(nameKey(name), name);
  }
  return [...names.values()].slice(0, MAX_REQUIRED_CERTIFICATES);
};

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
