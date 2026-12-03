/**
 * Job architecture (PLAN_V2 M5): a position's grade from six weighted factors, and the standards of the employee
 * levels Q1-Q5. Three things are kept apart on purpose (PLAN_V2 M5): the grade belongs to the position, the Q level to
 * the person, and performance (M6) to the period - none is worked out from another.
 *
 *   score = Σ factor × weight / 100, factors 1-5:
 *     knowledge 20 · complexity 20 · scope of responsibility 20 · decision authority 15 · experience 10 · impact 15
 *   e.g. (4·20 + 3·20 + 4·20 + 3·15 + 3·10 + 4·15) / 100 = 3.55  →  band G4
 *
 * A proposed grade is approved through the approval matrix (approvals.ts, type job_grade). Pure functions;
 * SkillsService and ApprovalsService call them; jobs.spec.ts states the rules.
 */

export const GRADE_FACTORS = [
  { key: 'knowledge', weight: 20 },
  { key: 'complexity', weight: 20 },
  { key: 'scope', weight: 20 },
  { key: 'authority', weight: 15 },
  { key: 'experience', weight: 10 },
  { key: 'impact', weight: 15 },
] as const;

export type GradeFactor = (typeof GRADE_FACTORS)[number]['key'];
export type GradeFactors = Record<GradeFactor, number>;
export type GradeStatus = 'none' | 'proposed' | 'approved';

/** All six factors, each a whole 1-5, or null when any is missing. */
export const cleanFactors = (input: unknown): GradeFactors | null => {
  const raw = (input ?? {}) as Record<string, unknown>;
  const factors = {} as GradeFactors;
  for (const { key } of GRADE_FACTORS) {
    const value = Math.round(Number(raw[key]));
    if (!(value >= 1 && value <= 5)) return null;
    factors[key] = value;
  }
  return factors;
};

/** The weighted score, two decimals: 1.00 … 5.00. */
export const gradeScore = (factors: GradeFactors) =>
  Math.round(GRADE_FACTORS.reduce((sum, { key, weight }) => sum + factors[key] * weight, 0)) / 100;

/** The band a score falls in: G1 below 1.5, G2 below 2.5, G3 below 3.5, G4 below 4.5, G5 from 4.5. */
export const gradeBand = (score: number) => `G${Math.min(5, Math.max(1, Math.floor(score + 0.5)))}`;

/**
 * Positions of the same job family, highest score first, so a proposed grade is read beside its neighbours
 * (PLAN_V2 M5 "ижил албан тушаалтай харьцуулах"). Positions with no score are left out.
 */
export const compareInFamily = <T extends { position: string; jobFamily?: string | null; gradeScore?: number | null }>(
  positions: T[],
  family: string | null | undefined,
) => {
  const key = (family ?? '').trim().toLowerCase();
  if (!key) return [];
  return positions
    .filter((row) => (row.jobFamily ?? '').trim().toLowerCase() === key && typeof row.gradeScore === 'number')
    .sort((a, b) => (b.gradeScore as number) - (a.gradeScore as number) || a.position.localeCompare(b.position));
};

/** What each employee level stands for, as the organisation writes it. */
export interface LevelStandard {
  level: number;
  title: string;
  knowledge: string;
  duties: string;
  authority: string;
  responsibility: string;
}

/** Q1-Q5 as stored: exactly five, in order, each text trimmed and capped; a missing level gets empty text. */
export const cleanLevels = (input: unknown): LevelStandard[] => {
  const rows = Array.isArray(input) ? input : [];
  const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  return [1, 2, 3, 4, 5].map((level) => {
    const row = (rows.find((item) => Number(item?.level) === level) ?? {}) as Record<string, unknown>;
    return {
      level,
      title: text(row.title, 80) || `Q${level}`,
      knowledge: text(row.knowledge, 1000),
      duties: text(row.duties, 1000),
      authority: text(row.authority, 1000),
      responsibility: text(row.responsibility, 1000),
    };
  });
};

/** A person's level: a whole 1-5, or null (not set). */
export const cleanQLevel = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const level = Math.round(Number(value));
  return level >= 1 && level <= 5 ? level : null;
};
