/**
 * Skills (PLAN_V2 M4): the organisation's catalogue of skills in four groups, the level each position needs, and
 * the gap between that and what each person has - which is what training (M8) is planned from - plus "who can do
 * what", to find somebody for a piece of work.
 *
 *   catalogue   A core · B professional/technical · C leadership · D strategic; levels 1 Beginner … 5 Expert
 *   position    "Welder" needs Welding 4, Safety 3   (matched to a person by their position title)
 *   person      their skills, 1-5, on their profile (people.ts; a manager sets them or approves a request)
 *   gap         needed − has, for every requirement the person falls short of
 *
 * Positions are the titles people already carry (users.position), compared without case or surrounding spaces, until
 * M1 brings positions of their own. Pure functions; SkillsService loads and saves; skills.spec.ts states the rules.
 */

export type SkillGroup = 'A' | 'B' | 'C' | 'D';
export const SKILL_GROUPS: SkillGroup[] = ['A', 'B', 'C', 'D'];
export const MAX_REQUIREMENTS = 20;

export interface Requirement {
  name: string;
  level: number;
}

/** A catalogue entry from what an administrator typed, or null. */
export const cleanCatalogItem = (input: unknown): { name: string; group: SkillGroup; description: string } | null => {
  const raw = (input ?? {}) as Record<string, unknown>;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 60) : '';
  const group = SKILL_GROUPS.includes(raw.group as SkillGroup) ? (raw.group as SkillGroup) : null;
  if (!name || !group) return null;
  const description = typeof raw.description === 'string' ? raw.description.trim().slice(0, 500) : '';
  return { name, group, description };
};

/** How a position title is compared: "  Welder " and "welder" are the same position. */
export const positionKey = (position: string | null | undefined) => (position ?? '').trim().toLowerCase();

/** A position's requirements as stored: each skill once, levels 1-5, at most MAX_REQUIREMENTS. */
export const cleanRequirements = (input: unknown): Requirement[] => {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: Requirement[] = [];
  for (const item of input) {
    const name = typeof item?.name === 'string' ? item.name.trim().slice(0, 60) : '';
    const level = Math.round(Number(item?.level));
    if (!name || !(level >= 1 && level <= 5) || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ name, level });
    if (out.length === MAX_REQUIREMENTS) break;
  }
  return out;
};

export interface Gap {
  name: string;
  required: number;
  current: number;
  /** required − current, at least 1. */
  gap: number;
}

/** Where a person falls short of their position: biggest gap first. A skill they do not have counts as 0. */
export const gapsFor = (skills: Requirement[] | null | undefined, requirements: Requirement[]): Gap[] => {
  const has = new Map((skills ?? []).map((skill) => [skill.name.toLowerCase(), skill.level]));
  return requirements
    .map((requirement) => {
      const current = has.get(requirement.name.toLowerCase()) ?? 0;
      return { name: requirement.name, required: requirement.level, current, gap: requirement.level - current };
    })
    .filter((row) => row.gap > 0)
    .sort((a, b) => b.gap - a.gap || a.name.localeCompare(b.name));
};

/** How many people fall short in each skill, most first: the training plan's starting list (M8). */
export const trainingNeeds = (gapsByPerson: Array<{ userId: string; gaps: Gap[] }>) => {
  const bySkill = new Map<string, { name: string; people: string[]; totalGap: number }>();
  for (const { userId, gaps } of gapsByPerson) {
    for (const gap of gaps) {
      const key = gap.name.toLowerCase();
      const row = bySkill.get(key) ?? { name: gap.name, people: [], totalGap: 0 };
      row.people.push(userId);
      row.totalGap += gap.gap;
      bySkill.set(key, row);
    }
  }
  return [...bySkill.values()].sort((a, b) => b.people.length - a.people.length || b.totalGap - a.totalGap || a.name.localeCompare(b.name));
};

/** Who has a skill at `minLevel` or above, strongest first ("who can do what"). */
export const findPeople = (
  people: Array<{ userId: string; skills: Requirement[] | null | undefined }>,
  skill: string,
  minLevel = 1,
) => {
  const key = skill.trim().toLowerCase();
  if (!key) return [];
  return people
    .map((person) => ({ userId: person.userId, level: (person.skills ?? []).find((s) => s.name.toLowerCase() === key)?.level ?? 0 }))
    .filter((row) => row.level >= Math.max(1, minLevel))
    .sort((a, b) => b.level - a.level || a.userId.localeCompare(b.userId));
};
