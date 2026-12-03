/**
 * A person's certificates and CV (PLAN_V2 M4). Both live on the work profile (person_profiles.certificates, .cv):
 * a manager (people:update) records certificates, since the organisation answers for them; the person writes their
 * own CV. These rules clean what was typed, say whether a certificate still holds, and pick the ones to remind
 * about. PeopleService stores and shows them; CertificateReminderService sends the reminders each morning.
 */

export const MAX_CERTIFICATES = 30;
/** A certificate this close to its end is "expiring", and its holder and their manager are told once. */
export const EXPIRY_WARNING_DAYS = 30;
export const MAX_CV_ROWS = 20;

export interface Certificate {
  name: string;
  issuer: string;
  issuedOn: string | null;
  /** None = does not expire. */
  expiresOn: string | null;
}

export type CertificateStatus = 'valid' | 'expiring' | 'expired' | 'permanent';

export interface CvEducation {
  school: string;
  degree: string;
  year: number | null;
}

export interface CvExperience {
  employer: string;
  role: string;
  /** Months, "2019-09"; `to` none = still there. */
  from: string | null;
  to: string | null;
}

export interface Cv {
  summary: string;
  education: CvEducation[];
  experience: CvExperience[];
}

export const EMPTY_CV: Cv = { summary: '', education: [], experience: [] };

const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const day = (value: unknown) => (typeof value === 'string' && DAY_PATTERN.test(value) && !Number.isNaN(Date.parse(value)) ? value : null);
const month = (value: unknown) => (typeof value === 'string' && MONTH_PATTERN.test(value) ? value : null);

/** Days from `from` to `to`, both "YYYY-MM-DD". */
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * The certificates as typed, cleaned; null when something cannot be accepted (no name, a date that is not a day,
 * an end before the start, too many), so the caller refuses the whole change rather than keep part of it.
 */
export const cleanCertificates = (input: unknown): Certificate[] | null => {
  if (!Array.isArray(input) || input.length > MAX_CERTIFICATES) return null;
  const rows: Certificate[] = [];
  for (const raw of input) {
    const row = (raw ?? {}) as Record<string, unknown>;
    const name = text(row.name, 120);
    if (name.length < 2) return null;
    const issuedOn = row.issuedOn ? day(row.issuedOn) : null;
    const expiresOn = row.expiresOn ? day(row.expiresOn) : null;
    if ((row.issuedOn && !issuedOn) || (row.expiresOn && !expiresOn)) return null;
    if (issuedOn && expiresOn && expiresOn < issuedOn) return null;
    rows.push({ name, issuer: text(row.issuer, 120), issuedOn, expiresOn });
  }
  return rows;
};

export const certificateStatus = (certificate: Pick<Certificate, 'expiresOn'>, today: string): CertificateStatus => {
  if (!certificate.expiresOn) return 'permanent';
  if (certificate.expiresOn < today) return 'expired';
  return daysBetween(today, certificate.expiresOn) <= EXPIRY_WARNING_DAYS ? 'expiring' : 'valid';
};

/** For the card: each certificate with its status, the soonest to end first and the lasting ones last. */
export const certificatesWithStatus = (certificates: Certificate[] | null | undefined, today: string) =>
  [...(certificates ?? [])]
    .sort((a, b) => (a.expiresOn ?? '9999').localeCompare(b.expiresOn ?? '9999') || a.name.localeCompare(b.name))
    .map((certificate) => ({ ...certificate, status: certificateStatus(certificate, today) }));

/** The certificates to remind about this morning: those now inside the warning window and not yet ended. */
export const certificatesToRemind = (certificates: Certificate[] | null | undefined, today: string) =>
  (certificates ?? []).filter((certificate) => certificateStatus(certificate, today) === 'expiring');

/** The CV as the person typed it, cleaned; null when it is not a CV at all. */
export const cleanCv = (input: unknown): Cv | null => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const list = (value: unknown) => (Array.isArray(value) ? value.slice(0, MAX_CV_ROWS) : []);
  const education = list(raw.education)
    .map((row) => (row ?? {}) as Record<string, unknown>)
    .map((row) => {
      const year = Number(row.year);
      return { school: text(row.school, 160), degree: text(row.degree, 160), year: Number.isInteger(year) && year >= 1950 && year <= 2100 ? year : null };
    })
    .filter((row) => row.school);
  const experience = list(raw.experience)
    .map((row) => (row ?? {}) as Record<string, unknown>)
    .map((row) => ({ employer: text(row.employer, 160), role: text(row.role, 160), from: month(row.from), to: month(row.to) }))
    .filter((row) => row.employer && !(row.from && row.to && row.to < row.from))
    // The latest job first, as a CV reads.
    .sort((a, b) => (b.to ?? '9999').localeCompare(a.to ?? '9999') || (b.from ?? '').localeCompare(a.from ?? ''));
  return { summary: text(raw.summary, 2000), education, experience };
};
