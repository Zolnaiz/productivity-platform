// The job description template (job-description.ts): its headings, a new description, and what a description lacks.
import { cleanSections, draftFrom, MAX_SECTIONS, missingSections } from './job-description';

describe('job description template', () => {
  it('keeps each heading once, trimmed, and only so many', () => {
    expect(cleanSections([' Purpose ', 'purpose', '', 4, 'Main duties'])).toEqual(['Purpose', 'Main duties']);
    expect(cleanSections('Purpose')).toEqual([]);
    expect(cleanSections(Array.from({ length: 20 }, (_, n) => `H${n}`))).toHaveLength(MAX_SECTIONS);
  });

  it('starts a description as the headings, each with room under it', () => {
    expect(draftFrom(['Purpose', 'Main duties'])).toBe('Purpose:\n\nMain duties:\n');
    expect(draftFrom([])).toBe('');
  });

  it('names the headings a description lacks, whatever their case', () => {
    const sections = ['Purpose', 'Main duties', 'Requirements'];
    expect(missingSections('PURPOSE: keep the line running\nMain duties - weld, check', sections)).toEqual(['Requirements']);
    expect(missingSections('', sections)).toEqual(sections);
    expect(missingSections(null, [])).toEqual([]);
    // A heading mentioned inside a sentence is not a heading.
    expect(missingSections('Welds frames. Requirements follow later.', ['Requirements'])).toEqual(['Requirements']);
  });
});
