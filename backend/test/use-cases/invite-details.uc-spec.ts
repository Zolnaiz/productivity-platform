/** UC-17: what the file says of a person is theirs when they join. */
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { hashInvitationToken } from '../../src/auth/invitation-token';
import { bootApp, buildTeam, clientFor, data, Team } from './app';

let app: INestApplication;
let team: Team;

beforeAll(async () => {
  app = await bootApp();
  team = await buildTeam(app);
});

afterAll(async () => {
  await app?.close();
});

it('names, places and titles the person from the file; only an administrator chooses the department', async () => {
  const department = data(await team.owner.post('/departments', { name: 'Workshop 1' }));
  const email = `welder.${Date.now()}@uc.test`;
  const row = { email, role: 'user', firstName: 'Bat', lastName: 'Dorj', position: 'Welder', department: 'workshop 1' };

  const error = async (client: Team['owner'], change: object) =>
    data(await client.post('/auth/invitations/import', { rows: [{ ...row, ...change }], dryRun: true })).rows[0].error;
  expect(await error(team.owner, { department: 'Workshop 9' })).toBe('department_unknown');
  expect(await error(team.owner, { firstName: 'x'.repeat(51) })).toBe('details_too_long');
  expect(await error(team.manager, {})).toBe('department_not_allowed');
  expect(await error(team.manager, { department: '' })).toBeUndefined();

  expect(data(await team.owner.post('/auth/invitations/import', { rows: [row] })).valid).toBe(1);

  // The file's answer never carries a token, so the link is made again here the way the mail would hold it.
  await app.get(DataSource).query('UPDATE invitations SET token_hash = $1 WHERE email = $2', [hashInvitationToken(email), email]);

  const link = `/auth/invitations/token/${encodeURIComponent(email)}`;
  expect(data(await team.anonymous.get(link))).toMatchObject({ email, firstName: 'Bat', lastName: 'Dorj' });
  expect((await team.anonymous.post(`${link}/accept`, { firstName: 'Bat', lastName: 'Dorj', password: 'Password123' })).status).toBe(201);

  const session = data(await team.anonymous.post('/auth/login', { email, password: 'Password123' }));
  const people = data<any[]>(await clientFor(app, session.access_token).get('/users/directory'));
  expect(people.find((person) => person.id === session.user.id)).toMatchObject({ position: 'Welder', departmentId: department.id });
});
