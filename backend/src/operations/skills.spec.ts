// Skills (skills.ts): catalogue entries, position requirements, gaps, training needs, "who can do what".
import { cleanCatalogItem, cleanRequirements, findPeople, gapsFor, MAX_REQUIREMENTS, positionKey, trainingNeeds } from './skills';

describe('skills', () => {
  it('a catalogue entry has a name and one of the four groups', () => {
    expect(cleanCatalogItem({ name: ' Welding ', group: 'B' })).toEqual({ name: 'Welding', group: 'B', description: '' });
    expect(cleanCatalogItem({ name: 'Welding', group: 'E' })).toBeNull();
    expect(cleanCatalogItem({ group: 'A' })).toBeNull();
  });

  it('positions are compared without case or spaces; requirements are each skill once, 1-5', () => {
    expect(positionKey('  Welder ')).toBe(positionKey('welder'));
    expect(cleanRequirements([{ name: 'Welding', level: 4 }, { name: 'welding', level: 2 }, { name: 'Safety', level: 9 }])).toEqual([
      { name: 'Welding', level: 4 },
    ]);
    expect(cleanRequirements(Array.from({ length: 30 }, (_, i) => ({ name: `S${i}`, level: 1 })))).toHaveLength(MAX_REQUIREMENTS);
  });

  it('the gap is what the position needs less what the person has; a missing skill is 0', () => {
    const needs = [{ name: 'Welding', level: 4 }, { name: 'Safety', level: 3 }, { name: 'Excel', level: 1 }];
    expect(gapsFor([{ name: 'welding', level: 2 }, { name: 'Excel', level: 3 }], needs)).toEqual([
      { name: 'Safety', required: 3, current: 0, gap: 3 },
      { name: 'Welding', required: 4, current: 2, gap: 2 },
    ]);
    expect(gapsFor(undefined, [])).toEqual([]);
  });

  it('training needs list the skills most people fall short in', () => {
    const needs = trainingNeeds([
      { userId: 'a', gaps: [{ name: 'Safety', required: 3, current: 0, gap: 3 }] },
      { userId: 'b', gaps: [{ name: 'safety', required: 3, current: 2, gap: 1 }, { name: 'Welding', required: 4, current: 2, gap: 2 }] },
    ]);
    expect(needs[0]).toEqual({ name: 'Safety', people: ['a', 'b'], totalGap: 4 });
    expect(needs[1].name).toBe('Welding');
  });

  it('finds who can do something, strongest first', () => {
    const people = [
      { userId: 'a', skills: [{ name: 'Welding', level: 2 }] },
      { userId: 'b', skills: [{ name: 'welding', level: 5 }] },
      { userId: 'c', skills: [] },
    ];
    expect(findPeople(people, 'Welding')).toEqual([{ userId: 'b', level: 5 }, { userId: 'a', level: 2 }]);
    expect(findPeople(people, 'Welding', 3)).toEqual([{ userId: 'b', level: 5 }]);
    expect(findPeople(people, '  ')).toEqual([]);
  });
});
