/**
 * Performance (PLAN_V2 M6): KPIs and how each is counted, the weighted score of a period, the 1-5 rating it suggests,
 * and the steps of a review. Stress and workload (M12) are never read here, and neither is the position's grade or
 * the person's Q level (M5): performance is kept apart from both.
 *
 *   achievement (%) by method:
 *     higher     actual / target × 100                    (more is better: tasks done, audit score)
 *     lower      target / actual × 100                    (less is better: days to fix, defects)
 *     range      100 inside [min, max], falling off outside by the distance relative to the range
 *     milestone  done milestones / all × 100
 *     rating     rating / 5 × 100                         (a judged 1-5)
 *   capped at MAX_ACHIEVEMENT, so one runaway KPI cannot hide the others;  weighted = achievement × weight
 *   period score = Σ weighted / Σ weight  →  rating 5 Outstanding (≥ 120) · 4 Exceeds (≥ 105) · 3 Meets (≥ 90)
 *                                               · 2 Needs improvement (≥ 70) · 1 Unsatisfactory
 *
 *   review:  self ─ submit ─► manager ─ submit ─► hr ─ approve ─► approved ─ acknowledge / dispute (the person)
 *
 * Pure functions; PerformanceService loads, saves and fills KPIs from the system's records (K1, tasks, projects, 5S);
 * performance.spec.ts states the rules.
 */

export type KpiMethod = 'higher' | 'lower' | 'range' | 'milestone' | 'rating';
export const KPI_METHODS: KpiMethod[] = ['higher', 'lower', 'range', 'milestone', 'rating'];

/** Where an actual comes from: typed by hand, or counted from the system's own records with the evidence behind it. */
export type KpiSource = 'manual' | 'k1_on_time' | 'tasks_done' | 'project_progress' | 'audit_score';
export const KPI_SOURCES: KpiSource[] = ['manual', 'k1_on_time', 'tasks_done', 'project_progress', 'audit_score'];

export const MAX_ACHIEVEMENT = 150;

export interface KpiLike {
  method: string;
  target?: number | null;
  rangeMin?: number | null;
  rangeMax?: number | null;
  milestones?: Array<{ title: string; done: boolean }> | null;
  weight: number;
}

const cap = (value: number) => Math.round(Math.min(Math.max(value, 0), MAX_ACHIEVEMENT) * 10) / 10;

/** How far `actual` goes towards the KPI, in percent (null when there is nothing to measure yet). */
export const achievement = (kpi: KpiLike, actual: number | null | undefined): number | null => {
  switch (kpi.method) {
    case 'milestone': {
      const all = kpi.milestones ?? [];
      return all.length ? cap((all.filter((m) => m.done).length / all.length) * 100) : null;
    }
    case 'rating':
      return actual === null || actual === undefined ? null : cap((Number(actual) / 5) * 100);
    case 'range': {
      if (actual === null || actual === undefined || kpi.rangeMin == null || kpi.rangeMax == null) return null;
      const width = Math.max(kpi.rangeMax - kpi.rangeMin, 1e-9);
      if (actual >= kpi.rangeMin && actual <= kpi.rangeMax) return 100;
      const off = actual < kpi.rangeMin ? kpi.rangeMin - actual : actual - kpi.rangeMax;
      return cap(100 - (off / width) * 100);
    }
    case 'lower':
      if (actual === null || actual === undefined || !kpi.target) return null;
      return actual <= 0 ? MAX_ACHIEVEMENT : cap((kpi.target / actual) * 100);
    default:
      if (actual === null || actual === undefined || !kpi.target) return null;
      return cap((actual / kpi.target) * 100);
  }
};

/** The period's score: achievements weighted, over the weights of the KPIs that could be measured. */
export const periodScore = (rows: Array<{ weight: number; achievement: number | null }>) => {
  const measured = rows.filter((row) => row.achievement !== null && row.weight > 0);
  const weights = measured.reduce((sum, row) => sum + row.weight, 0);
  if (!weights) return null;
  return Math.round((measured.reduce((sum, row) => sum + (row.achievement as number) * row.weight, 0) / weights) * 10) / 10;
};

/** The 1-5 rating a score suggests (PLAN_V2 M6); the manager may still decide otherwise. */
export const ratingFor = (score: number | null): number | null => {
  if (score === null) return null;
  if (score >= 120) return 5;
  if (score >= 105) return 4;
  if (score >= 90) return 3;
  if (score >= 70) return 2;
  return 1;
};

/** Weights should add up to 100; the screen says so when they do not, the score still divides by the real sum. */
export const weightsComplete = (kpis: Array<{ weight: number }>) => kpis.reduce((sum, kpi) => sum + kpi.weight, 0) === 100;

/** A period: a month "2026-11", a quarter "2026-Q4" or a year "2026". */
export const isPeriod = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}(-(0[1-9]|1[0-2])|-Q[1-4])?$/.test(value);

/** The first and last day of a period, YYYY-MM-DD. */
export const periodDays = (period: string): { from: string; to: string } => {
  const year = Number(period.slice(0, 4));
  const last = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const day = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  if (/-Q\d$/.test(period)) {
    const q = Number(period.slice(-1));
    const first = (q - 1) * 3 + 1;
    return { from: day(year, first, 1), to: day(year, first + 2, last(year, first + 2)) };
  }
  if (period.length === 7) {
    const month = Number(period.slice(5, 7));
    return { from: day(year, month, 1), to: day(year, month, last(year, month)) };
  }
  return { from: day(year, 1, 1), to: day(year, 12, 31) };
};

/** A KPI as stored, from what a manager typed, or the field that is wrong. */
export const cleanKpi = (input: Record<string, unknown> | null | undefined) => {
  const raw = input ?? {};
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 160) : '';
  if (title.length < 2) return { invalid: 'title' } as const;
  const method = KPI_METHODS.includes(raw.method as KpiMethod) ? (raw.method as KpiMethod) : null;
  if (!method) return { invalid: 'method' } as const;
  const source = KPI_SOURCES.includes(raw.source as KpiSource) ? (raw.source as KpiSource) : 'manual';
  if (!isPeriod(raw.period)) return { invalid: 'period' } as const;
  const number = (value: unknown) => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value));
  const weight = Math.round(Number(raw.weight));
  if (!(weight >= 0 && weight <= 100)) return { invalid: 'weight' } as const;
  const target = number(raw.target);
  if ((method === 'higher' || method === 'lower') && !target) return { invalid: 'target' } as const;
  const rangeMin = number(raw.rangeMin);
  const rangeMax = number(raw.rangeMax);
  if (method === 'range' && (rangeMin === null || rangeMax === null || rangeMin > rangeMax)) return { invalid: 'range' } as const;
  const milestones = Array.isArray(raw.milestones)
    ? raw.milestones
        .filter((m) => typeof m?.title === 'string' && m.title.trim())
        .slice(0, 20)
        .map((m) => ({ title: String(m.title).trim().slice(0, 160), done: m.done === true }))
    : [];
  if (method === 'milestone' && !milestones.length) return { invalid: 'milestones' } as const;
  return {
    title,
    description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 1000) : '',
    unit: typeof raw.unit === 'string' ? raw.unit.trim().slice(0, 20) : '',
    method,
    source,
    sourceRef: typeof raw.sourceRef === 'string' ? raw.sourceRef : null,
    period: raw.period as string,
    baseline: number(raw.baseline),
    target,
    rangeMin,
    rangeMax,
    milestones,
    weight,
  };
};

export type ReviewStage = 'self' | 'manager' | 'hr' | 'approved';

/** Who may act on a review at its stage: the person at "self", a manager at "manager", HR (org:update) at "hr". */
export const reviewStepRefusal = (
  review: { userId: string; stage: string },
  actor: { id: string; isManager: boolean; isHr: boolean },
): 'not_yours' | 'self_review' | null => {
  if (review.stage === 'self') return review.userId === actor.id ? null : 'not_yours';
  if (review.userId === actor.id) return 'self_review';
  if (review.stage === 'manager') return actor.isManager ? null : 'not_yours';
  if (review.stage === 'hr') return actor.isHr ? null : 'not_yours';
  return 'not_yours';
};

export const nextStage = (stage: string): ReviewStage =>
  stage === 'self' ? 'manager' : stage === 'manager' ? 'hr' : 'approved';

export const cleanRating = (value: unknown): number | null => {
  const rating = Math.round(Number(value));
  return rating >= 1 && rating <= 5 ? rating : null;
};

/**
 * 360° feedback as the person reads it: their manager's by name, colleagues' without names and only once three have
 * answered (one colleague's words alone would say who wrote them) - the same rule as the SUS results.
 */
export const feedbackForPerson = <T extends { relation: string; fromUserId: string }>(rows: T[]) => {
  const peers = rows.filter((row) => row.relation === 'peer');
  return {
    manager: rows.filter((row) => row.relation === 'manager'),
    peers: peers.length >= 3 ? peers.map(({ fromUserId: _hidden, ...rest }) => rest) : [],
    peersWaiting: peers.length < 3 ? peers.length : 0,
  };
};
