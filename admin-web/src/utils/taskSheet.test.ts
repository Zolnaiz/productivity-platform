/** Unit test for taskSheet.ts. */
import { describe, expect, it } from 'vitest';
import { dayFromCell, tasksFromSheet } from './taskSheet';

describe('tasksFromSheet', () => {
  it('finds the columns by their Mongolian or English headings, in any order', () => {
    expect(tasksFromSheet([['Хугацаа', 'Ажил', 'Хариуцагч', 'Ач холбогдол', 'Өөр'], ['46387', 'Хаалт солих', 'bat@x.mn', 'Өндөр', '1']])).toEqual([
      { title: 'Хаалт солих', description: '', project: '', assignee: 'bat@x.mn', dueDate: '2026-12-31', priority: 'high' },
    ]);
    expect(tasksFromSheet([['Task', 'Project'], ['Paint', 'Line 2']])).toMatchObject([{ title: 'Paint', project: 'Line 2', priority: '' }]);
  });

  it('is null without a heading for the task, rather than a guess', () => {
    expect(tasksFromSheet([['Paint', 'Line 2']])).toBeNull();
    expect(tasksFromSheet([])).toBeNull();
  });
});

describe('dayFromCell', () => {
  it.each([
    ['46387', '2026-12-31'],
    ['46387.5', '2026-12-31'],
    ['2026.12.1', '2026-12-01'],
    ['2026/12/31', '2026-12-31'],
    ['2026-12-31 08:00', '2026-12-31'],
    ['', ''],
    // Which is the month cannot be told, so it is left for the server to refuse.
    ['01/02/2026', '01/02/2026'],
    ['12', '12'],
  ])('reads %j as %j', (cell, day) => {
    expect(dayFromCell(cell)).toBe(day);
  });
});
