// The rules about people (people.ts): capacity, skills, level, work pressure, feeling, age.
import {
  capacityOrDefault,
  cleanBirthYear,
  cleanCapacity,
  cleanFeeling,
  cleanSkills,
  experience,
  feelingVisible,
  groupAverage,
  MAX_SKILLS,
  topSkills,
  visibleAge,
  workPressure,
} from './people';

describe('people', () => {
  it('capacity is whole hours between 0 and 80, the full week by default', () => {
    expect(cleanCapacity('20')).toBe(20);
    expect(cleanCapacity(99)).toBe(80);
    expect(cleanCapacity(-3)).toBe(0);
    expect(cleanCapacity('abc')).toBeNull();
    expect(capacityOrDefault(null)).toBe(40);
    expect(capacityOrDefault(0)).toBe(0);
  });

  it('skills are named once, 1-5, and capped', () => {
    expect(
      cleanSkills([
        { name: ' Welding ', level: 4 },
        { name: 'welding', level: 2 },
        { name: 'Excel', level: 9 },
        { name: '', level: 3 },
        'junk',
      ]),
    ).toEqual([{ name: 'Welding', level: 4 }]);
    expect(cleanSkills(Array.from({ length: 20 }, (_, i) => ({ name: `S${i}`, level: 1 })))).toHaveLength(MAX_SKILLS);
    expect(cleanSkills('x')).toEqual([]);
    expect(topSkills([{ name: 'B', level: 2 }, { name: 'A', level: 5 }, { name: 'C', level: 5 }], 2)).toEqual([
      { name: 'A', level: 5 },
      { name: 'C', level: 5 },
    ]);
  });

  it('level comes from points earned by finished, checked work', () => {
    const none = { tasksDone: 0, tasksOnTime: 0, documentsApproved: 0, ideasTakenUp: 0, auditRuns: 0 };
    expect(experience(none)).toEqual({ xp: 0, level: 1, levelStartsAt: 0, nextLevelAt: 100 });
    // 8 tasks, 6 on time, 1 approved = 80 + 30 + 10 = 120 points: level 2.
    expect(experience({ ...none, tasksDone: 8, tasksOnTime: 6, documentsApproved: 1 })).toMatchObject({ xp: 120, level: 2, nextLevelAt: 300 });
    expect(experience({ ...none, ideasTakenUp: 50 })).toMatchObject({ xp: 1000, level: 5 });
  });

  describe('work pressure', () => {
    it('rises with the load against the person’s own capacity', () => {
      expect(workPressure(undefined, 40)).toMatchObject({ score: 1, percent: 0 });
      expect(workPressure({ hours: 34, overdue: 0, open: 2 }, 40)).toMatchObject({ score: 3, reasons: ['near_capacity'] });
      // The same 34 hours on a 20-hour week is too much.
      expect(workPressure({ hours: 34, overdue: 0, open: 2 }, 20)).toMatchObject({ score: 5, level: 'over' });
    });

    it('late work adds to it, and work waiting on somebody on leave is at the top', () => {
      expect(workPressure({ hours: 10, overdue: 2, open: 5 }, 40)).toMatchObject({ score: 2, reasons: ['overdue', 'many_open'] });
      expect(workPressure({ hours: 4, overdue: 0, open: 1 }, 0)).toMatchObject({ score: 5, reasons: ['unavailable'] });
      expect(workPressure(undefined, 0)).toMatchObject({ score: 1 });
    });
  });

  it('a feeling is 1-5 or nothing; only the person and, if they share it, their manager see it', () => {
    expect(cleanFeeling('4')).toBe(4);
    expect(cleanFeeling(7)).toBeNull();
    expect(cleanFeeling(null)).toBeNull();
    const person = { userId: 'u1', departmentManagerId: 'm1' };
    expect(feelingVisible('u1', person, false)).toBe(true);
    expect(feelingVisible('m1', person, false)).toBe(false);
    expect(feelingVisible('m1', person, true)).toBe(true);
    expect(feelingVisible('x', person, true)).toBe(false);
  });

  it('a group average needs three answers', () => {
    expect(groupAverage([4, 5])).toBeNull();
    expect(groupAverage([4, 5, 2, null])).toBe(3.7);
  });

  it('age shows only when the organisation and the person both allow it', () => {
    expect(visibleAge(1990, 2026, true, true)).toBe(36);
    expect(visibleAge(1990, 2026, false, true)).toBeNull();
    expect(visibleAge(1990, 2026, true, false)).toBeNull();
    expect(cleanBirthYear('1990', 2026)).toBe(1990);
    expect(cleanBirthYear(2020, 2026)).toBeNull();
  });
});
