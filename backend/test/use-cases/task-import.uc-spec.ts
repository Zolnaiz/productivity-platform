/** An organization brings its existing work in from a file (POST /tasks/import). */
import { INestApplication } from '@nestjs/common';
import { bootApp, buildTeam, data, Team } from './app';

let app: INestApplication;
let team: Team;
let other: Team;

beforeAll(async () => {
  app = await bootApp();
  team = await buildTeam(app);
  other = await buildTeam(app);
});

afterAll(async () => {
  await app?.close();
});

const titles = async (of: Team) => data<any[]>(await of.owner.get('/tasks')).map((task) => task.title);

it('shows what is wrong first, then saves the good lines with their people and projects, and tells nobody', async () => {
  const { email } = data(await team.employee.get('/auth/me'));
  const rows = [
    { title: 'Replace the guard', assignee: email, project: 'Line 2', dueDate: '2026-12-31', priority: 'high' },
    { title: 'Repaint the floor', assignee: 'Manager Test', project: 'line 2' },
    { title: 'Nobody does this', assignee: 'Not Here' },
  ];

  const preview = data(await team.owner.post('/tasks/import', { rows, dryRun: true }));
  expect(preview).toMatchObject({ dryRun: true, total: 3, valid: 2, newProjects: ['Line 2'] });
  expect(preview.rows[2]).toEqual({ row: 3, title: 'Nobody does this', status: 'error', error: 'assignee_unknown' });
  expect(await titles(team)).toEqual([]);

  expect(data(await team.owner.post('/tasks/import', { rows }))).toMatchObject({ dryRun: false, valid: 2 });
  const projects = data<any[]>(await team.owner.get('/projects'));
  expect(projects.map((project) => project.name)).toEqual(['Line 2']);
  const mine = data<any[]>(await team.employee.get('/tasks'));
  expect(mine).toMatchObject([{ title: 'Replace the guard', projectId: projects[0].id, dueDate: '2026-12-31', priority: 'high', status: 'todo' }]);
  expect(data<any[]>(await team.employee.get('/notifications'))).toEqual([]);

  // Sent again once the bad line is put right: only that one is new.
  const again = data(await team.owner.post('/tasks/import', { rows: [...rows.slice(0, 2), { title: 'Nobody does this' }] }));
  expect(again).toMatchObject({ valid: 1, newProjects: [] });
  expect(await titles(team)).toHaveLength(3);
});

it('refuses anybody but an administrator, and does not know another organization’s people', async () => {
  expect((await team.manager.post('/tasks/import', { rows: [{ title: 'x' }] })).status).toBe(403);
  expect((await team.employee.post('/tasks/import', { rows: [{ title: 'x' }] })).status).toBe(403);

  const { email } = data(await team.employee.get('/auth/me'));
  const answer = data(await other.owner.post('/tasks/import', { rows: [{ title: 'For a stranger', assignee: email }] }));
  expect(answer.rows[0].error).toBe('assignee_unknown');
  expect(await titles(other)).toEqual([]);
});
