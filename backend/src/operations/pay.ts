/**
 * Pay structure (PLAN_V2 M9): for each employee level Q1-Q5 and each grade band G1-G5, the organisation's own
 * minimum, midpoint and maximum, and the parts pay is made of. These are reference figures the organisation entered -
 * never presented as market pay - and the system calculates no payroll, tax or social insurance (PLAN_V2 §4).
 *
 * Who sees what (Personal Data Protection Law: only as much as needed): a person sees the bands that apply to them
 * (their Q level, their position's approved grade); HR and authorised management (org:update) see all and change them.
 * Every read is written to the audit log (PayService).
 *
 * Pure functions; pay.spec.ts states the rules.
 */

export type BandKind = 'q' | 'grade';
export const PAY_COMPONENTS = ['base', 'performance', 'skill', 'responsibility', 'project', 'other'] as const;
export type PayComponent = (typeof PAY_COMPONENTS)[number];

export interface PayBand {
  kind: BandKind;
  /** "Q1"…"Q5" or "G1"…"G5". */
  key: string;
  min: number;
  mid: number;
  max: number;
  /** What a typical pay in the band is made of, as amounts; any part may be missing. */
  components: Partial<Record<PayComponent, number>>;
}

const KEYS: Record<BandKind, string[]> = { q: ['Q1', 'Q2', 'Q3', 'Q4', 'Q5'], grade: ['G1', 'G2', 'G3', 'G4', 'G5'] };

/** A band as stored, or the field that is wrong: a known key, 0 ≤ min ≤ mid ≤ max, parts not negative. */
export const cleanBand = (input: Record<string, unknown> | null | undefined): PayBand | { invalid: string } => {
  const kind = input?.kind === 'q' || input?.kind === 'grade' ? input.kind : null;
  if (!kind) return { invalid: 'kind' };
  const key = typeof input?.key === 'string' ? input.key.trim().toUpperCase() : '';
  if (!KEYS[kind].includes(key)) return { invalid: 'key' };
  const amount = (value: unknown) => (value === null || value === undefined || value === '' ? NaN : Number(value));
  const [min, mid, max] = [amount(input?.min), amount(input?.mid), amount(input?.max)];
  if (![min, mid, max].every((value) => Number.isFinite(value) && value >= 0) || !(min <= mid && mid <= max)) return { invalid: 'range' };
  const raw = (input?.components ?? {}) as Record<string, unknown>;
  const components: Partial<Record<PayComponent, number>> = {};
  for (const part of PAY_COMPONENTS) {
    if (raw[part] === undefined || raw[part] === null || raw[part] === '') continue;
    const value = Number(raw[part]);
    if (!Number.isFinite(value) || value < 0) return { invalid: 'components' };
    components[part] = value;
  }
  return { kind, key, min, mid, max, components };
};

/** The bands that apply to one person: their Q level's and their position's approved grade's. */
export const bandsFor = (bands: PayBand[], person: { qLevel?: number | null; gradeBand?: string | null }) =>
  bands.filter(
    (band) =>
      (band.kind === 'q' && person.qLevel && band.key === `Q${person.qLevel}`) ||
      (band.kind === 'grade' && person.gradeBand && band.key === person.gradeBand),
  );

/** Bands in their natural order: levels Q1-Q5 first, then grades G1-G5. */
export const sortBands = (bands: PayBand[]) =>
  [...bands].sort((a, b) => (a.kind === b.kind ? a.key.localeCompare(b.key) : a.kind === 'q' ? -1 : 1));
