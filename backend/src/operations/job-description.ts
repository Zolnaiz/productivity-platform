/**
 * The organisation's job description template (PLAN_V2 M5 "ажлын байрны тодорхойлолтын загвар"): the headings every
 * position's description should have - its purpose, duties, responsibility, authority, requirements and conditions,
 * as the organisation names them. A new description starts as those headings; each position says which it lacks.
 * The headings are the organisation's words, in its language, so the server keeps none of its own: with nothing
 * saved, the web offers its translated default (admin-web skills.jobDescription.defaultSections).
 *
 * Pure functions; SkillsService keeps the template in organization.settings.jobDescription; job-description.spec.ts.
 */

export const MAX_SECTIONS = 12;
const SECTION_MAX = 80;

const headingKey = (text: string) => text.trim().toLowerCase();

/** The headings as stored: trimmed, each once, none empty, at most MAX_SECTIONS. Anything but a list is none. */
export const cleanSections = (input: unknown): string[] => {
  if (!Array.isArray(input)) return [];
  const seen = new Map<string, string>();
  for (const value of input) {
    const heading = typeof value === 'string' ? value.trim().slice(0, SECTION_MAX) : '';
    if (heading && !seen.has(headingKey(heading))) seen.set(headingKey(heading), heading);
  }
  return [...seen.values()].slice(0, MAX_SECTIONS);
};

/** A new description: each heading on its own line, followed by a blank line to write under it. */
export const draftFrom = (sections: string[]) => sections.map((heading) => `${heading}:\n`).join('\n');

/**
 * The headings a description does not have yet: one counts as present when a line of the description begins with
 * it (any case), so "Main duties:" or "MAIN DUTIES -" both do. An empty description lacks them all.
 */
export const missingSections = (description: string | null | undefined, sections: string[]) => {
  const lines = (description ?? '').split('\n').map((line) => headingKey(line));
  return sections.filter((heading) => !lines.some((line) => line.startsWith(headingKey(heading))));
};
