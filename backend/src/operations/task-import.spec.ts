/** Unit test for task-import.ts: what each line of a file comes to. */
import { checkTaskRows, TaskImportInput } from './task-import';

const bat = { id: 'bat', email: 'bat@x.mn', firstName: 'Bat', lastName: 'Dorj' };
const check = (rows: TaskImportInput['rows'], more: Partial<TaskImportInput> = {}) =>
  checkTaskRows({ rows, people: [bat], projects: [{ id: 'p1', name: 'Line 2' }], tasks: [], ...more });

describe('checkTaskRows', () => {
  it('finds the person by address or by name either way round, and the project by name', () => {
    const rows = check([
      { title: ' Fix the guard ', assignee: 'BAT@x.mn', project: 'line  2', dueDate: '2026-12-31', priority: 'High' },
      { title: 'Second', assignee: 'Dorj Bat', project: 'Line 3' },
      { title: 'Third' },
    ]);
    expect(rows).toMatchObject([
      { row: 1, title: 'Fix the guard', assigneeId: 'bat', projectId: 'p1', dueDate: '2026-12-31', priority: 'high' },
      { row: 2, assigneeId: 'bat', newProject: 'Line 3', priority: 'medium' },
      { row: 3, assigneeId: undefined, projectId: undefined, newProject: undefined },
    ]);
    expect(rows.every((row) => !row.error)).toBe(true);
  });

  it.each([
    [{ title: '  ' }, 'title_missing'],
    [{ title: 'x'.repeat(301) }, 'title_too_long'],
    [{ title: 'a', project: 'x'.repeat(301) }, 'project_too_long'],
    [{ title: 'a', assignee: 'Nobody' }, 'assignee_unknown'],
    [{ title: 'a', dueDate: '31/12/2026' }, 'due_date_invalid'],
    [{ title: 'a', dueDate: '2026-02-30' }, 'due_date_invalid'],
    [{ title: 'a', priority: 'whenever' }, 'priority_invalid'],
  ])('says what is wrong with %j', (row, error) => {
    expect(check([row])[0].error).toBe(error);
  });

  it('does not choose between two people of one name', () => {
    expect(check([{ title: 'a', assignee: 'Bat Dorj' }], { people: [bat, { ...bat, id: 'other', email: 'b@x.mn' }] })[0].error).toBe('assignee_ambiguous');
  });

  it('takes the same work once, from the file or from before', () => {
    const tasks = [{ title: 'Old', projectId: 'p1', assigneeId: null, dueDate: null }];
    const errors = check([{ title: 'old', project: 'Line 2' }, { title: 'New' }, { title: 'new' }, { title: 'New', dueDate: '2026-12-31' }], { tasks }).map((row) => row.error);
    expect(errors).toEqual(['duplicate', undefined, 'duplicate', undefined]);
  });
});
