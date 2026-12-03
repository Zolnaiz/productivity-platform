// Set-up by organisation type (org-templates.ts).
import { missingOnly, ORG_TYPES, planFor, TEMPLATES } from './org-templates';

describe('organisation templates', () => {
  it('every type’s positions ask only for skills the template has', () => {
    for (const type of ORG_TYPES) {
      const template = TEMPLATES[type];
      for (const position of template.positions) {
        for (const need of position.requirements) expect(template.skills[need.skill]).toBeDefined();
      }
    }
  });

  it('plans numbered branches, the chosen departments, skills and positions in the organisation’s language', () => {
    const plan = planFor('factory', { branches: 2, departments: [0, 1] }, 'en');
    expect(plan.branches).toEqual(['Plant 1', 'Plant 2']);
    expect(plan.departments).toEqual(['Production', 'Quality']);
    expect(plan.positions.find((p) => p.position === 'Operator')?.requirements).toContainEqual({ name: 'Machine operation', level: 3 });
    const mn = planFor('restaurant', {}, 'mn');
    expect(mn.branches).toEqual(['Салбар']);
    expect(mn.departments).toHaveLength(4);
    expect(planFor('office', { branches: 99 }, 'en').branches).toHaveLength(20);
  });

  it('adds only what is missing', () => {
    expect(missingOnly(['Kitchen', 'Floor', 'Storeroom'], [' kitchen ', 'Bar'])).toEqual(['Floor', 'Storeroom']);
  });
});
