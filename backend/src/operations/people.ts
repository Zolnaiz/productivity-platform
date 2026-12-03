/**
 * The person behind the work (PLAN_V2 M4 card, M12 capacity and stress): how much a week they can give, their
 * level earned from their own records, the skills a manager has recorded, how much pressure the work puts on
 * them, and how they say they feel - with who may see which.
 *
 * Two kinds of "stress", never mixed (PLAN_V2 M12):
 *   work pressure  computed from the workload (load, late work, open tasks): a signal to lighten the work, never
 *                  a mark against the person;
 *   own feeling    1-5, given by the person in their weekly check-in, optional, seen by them and - only if they
 *                  say so - their department's manager; everybody else sees a team average of at least three.
 * Neither is used for appraisal, promotion or pay (PLAN_V2 M12); nothing in the code reads them for that.
 *
 * Pure functions; PeopleService loads the rows, people.spec.ts states the rules.
 */
import { LoadLevel, PersonWorkload, WEEKLY_CAPACITY_HOURS } from './workload';

/** A week's hours a profile may hold: nobody is planned past 80, and 0 means "not available" (leave). */
export const MAX_CAPACITY_HOURS = 80;
export const MAX_SKILLS = 12;
export const MAX_SKILL_NAME = 60;
/** The smallest group whose average feeling may be shown: the same rule as the SUS results. */
export const MIN_GROUP_FOR_AVERAGE = 3;

export interface Skill {
  name: string;
  /** 1 Beginner ... 5 Expert (PLAN_V2 M4). */
  level: number;
}

/** A week's capacity from what a manager typed; the full-time week when nothing sensible was given. */
export const cleanCapacity = (value: unknown): number | null => {
  const hours = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(hours)) return null;
  return Math.min(Math.max(Math.round(hours), 0), MAX_CAPACITY_HOURS);
};

export const capacityOrDefault = (hours?: number | null) =>
  typeof hours === 'number' && Number.isFinite(hours) ? hours : WEEKLY_CAPACITY_HOURS;

/** Skills as stored: named once each (case-insensitive), 1-5, at most MAX_SKILLS; anything else is dropped. */
export const cleanSkills = (input: unknown): Skill[] => {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const skills: Skill[] = [];
  for (const item of input) {
    const name = typeof item?.name === 'string' ? item.name.trim().slice(0, MAX_SKILL_NAME) : '';
    const level = Math.round(Number(item?.level));
    if (!name || !(level >= 1 && level <= 5) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    skills.push({ name, level });
    if (skills.length === MAX_SKILLS) break;
  }
  return skills;
};

/** The strongest skills first, for the card. */
export const topSkills = (skills: Skill[] | null | undefined, count = 5) =>
  [...(skills ?? [])].sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)).slice(0, count);

/** What a person's level is earned from: their own finished, checked work. */
export interface ExperienceRecords {
  tasksDone: number;
  /** Of those, finished on or before the due date (K1). */
  tasksOnTime: number;
  documentsApproved: number;
  ideasTakenUp: number;
  auditRuns: number;
}

/** Points per record. Finishing on time and having work approved count beyond merely finishing. */
export const XP = { taskDone: 10, onTime: 5, documentApproved: 10, ideaTakenUp: 20, auditRun: 5 } as const;

/** Level n starts at 100 × (1 + 2 + … + (n-1)) points: 0, 100, 300, 600, 1000 … - each level a little longer. */
const levelStart = (level: number) => (100 * (level - 1) * level) / 2;

export const experience = (records: ExperienceRecords) => {
  const xp =
    records.tasksDone * XP.taskDone +
    records.tasksOnTime * XP.onTime +
    records.documentsApproved * XP.documentApproved +
    records.ideasTakenUp * XP.ideaTakenUp +
    records.auditRuns * XP.auditRun;
  let level = 1;
  while (levelStart(level + 1) <= xp) level += 1;
  return { xp, level, levelStartsAt: levelStart(level), nextLevelAt: levelStart(level + 1) };
};

export type PressureReason = 'over_capacity' | 'near_capacity' | 'overdue' | 'many_open' | 'unavailable';

/**
 * Work pressure, 1 (light) to 5 (too much), from the person's load against their own capacity. A person with
 * no capacity this week (on leave) and any work is at 5: work is waiting on somebody who is not there.
 */
export const workPressure = (load: Pick<PersonWorkload, 'hours' | 'overdue' | 'open'> | undefined, capacityHours: number) => {
  const hours = load?.hours ?? 0;
  const reasons: PressureReason[] = [];
  if (capacityHours <= 0) {
    if (hours > 0 || (load?.open ?? 0) > 0) return { score: 5, percent: null, level: 'over' as LoadLevel, reasons: ['unavailable'] as PressureReason[] };
    return { score: 1, percent: null, level: 'free' as LoadLevel, reasons };
  }
  const percent = Math.round((hours / capacityHours) * 100);
  let score = percent > 120 ? 5 : percent > 100 ? 4 : percent >= 80 ? 3 : percent >= 50 ? 2 : 1;
  if (percent > 100) reasons.push('over_capacity');
  else if (percent >= 80) reasons.push('near_capacity');
  if ((load?.overdue ?? 0) > 0) {
    reasons.push('overdue');
    if ((load?.overdue ?? 0) >= 2) score += 1;
  }
  if ((load?.open ?? 0) >= 5) reasons.push('many_open');
  const level: LoadLevel = percent > 100 ? 'over' : percent >= 80 ? 'busy' : 'free';
  return { score: Math.min(score, 5), percent, level, reasons };
};

/** A feeling as given in a check-in: 1-5, or nothing. */
export const cleanFeeling = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const feeling = Math.round(Number(value));
  return feeling >= 1 && feeling <= 5 ? feeling : null;
};

/** Whether `viewerId` may see this person's own feeling: themselves, or their manager when they chose to share. */
export const feelingVisible = (
  viewerId: string,
  person: { userId: string; departmentManagerId?: string | null },
  shared: boolean,
) => viewerId === person.userId || (shared && !!person.departmentManagerId && viewerId === person.departmentManagerId);

/** The average of a group's feelings, one decimal, or null below MIN_GROUP_FOR_AVERAGE answers. */
export const groupAverage = (values: Array<number | null | undefined>) => {
  const given = values.filter((value): value is number => typeof value === 'number');
  if (given.length < MIN_GROUP_FOR_AVERAGE) return null;
  return Math.round((given.reduce((sum, value) => sum + value, 0) / given.length) * 10) / 10;
};

/** Age is shown only when the organisation turned it on and the person has not hidden it (PLAN_V2 M4). */
export const visibleAge = (
  birthYear: number | null | undefined,
  todayYear: number,
  organisationShowsAge: boolean,
  personShowsAge: boolean,
) => (organisationShowsAge && personShowsAge && birthYear && birthYear > 1900 && birthYear <= todayYear ? todayYear - birthYear : null);

export const cleanBirthYear = (value: unknown, todayYear: number): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const year = Math.round(Number(value));
  return year >= todayYear - 100 && year <= todayYear - 14 ? year : null;
};
