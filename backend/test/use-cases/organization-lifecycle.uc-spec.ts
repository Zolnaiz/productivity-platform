/** An organization's life on a shared server: registered whole or not at all, suspended and opened again by the operator. */
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { runOrganizations } from '../../src/cli/organizations';
import { UsersService } from '../../src/users/users.service';
import { bootApp, buildTeam, Client, clientFor, data, errorCode, Team } from './app';

let app: INestApplication;
let db: DataSource;
let team: Team;
let other: Team;
let organizationId: string;

const registration = (stamp: string) => ({
  firstName: 'Owner', lastName: 'Test', email: `life.${stamp}@uc.test`, password: 'Password123', organizationName: `Life ${stamp}`,
});

beforeAll(async () => {
  app = await bootApp();
  db = app.get(DataSource);
  team = await buildTeam(app);
  other = await buildTeam(app);
  organizationId = data(await team.owner.get('/auth/me')).organizationId;
});

afterAll(async () => {
  await app?.close();
});

describe('Registering an organization', () => {
  it('leaves nothing behind when the owner cannot be saved, so the name can be used again', async () => {
    const stamp = `${Date.now()}a`;
    const users = [...new Set([app.get(UsersService), ...(app as any).container.getModules().values()].flatMap((entry: any) =>
      entry instanceof UsersService ? [entry] : [entry.providers.get(UsersService)?.instance].filter(Boolean)))] as UsersService[];
    const broken = users.map((service) => jest.spyOn(service, 'create').mockRejectedValue(new Error('the database went away')));
    expect((await clientFor(app).post('/auth/register', registration(stamp))).status).toBe(500);
    broken.forEach((spy) => spy.mockRestore());

    expect(await db.query('SELECT 1 FROM organizations WHERE name = $1', [`Life ${stamp}`])).toEqual([]);
    expect((await clientFor(app).post('/auth/register', registration(stamp))).status).toBe(201);
  });

  it('answers a form sent twice at once with one organization and one refusal', async () => {
    const body = registration(`${Date.now()}b`);
    const answers = await Promise.all([1, 2, 3].map(() => clientFor(app).post('/auth/register', body)));
    expect(answers.map((answer) => answer.status).sort()).toEqual([201, 409, 409]);
    expect(await db.query('SELECT 1 FROM organizations WHERE name = $1', [body.organizationName])).toHaveLength(1);
  });

  it('refuses a password shorter than eight characters', async () => {
    const answer = await clientFor(app).post('/auth/register', { ...registration(`${Date.now()}c`), password: 'Pass123' });
    expect(answer.status).toBe(400);
  });
});

describe('Suspending an organization', () => {
  it('refuses its people at once, leaves everybody else alone, and opens again with everything there', async () => {
    const me = data(await team.employee.get('/auth/me'));
    const session = data(await team.anonymous.post('/auth/login', { email: me.email, password: 'Password123' }));
    const invited = data(await team.owner.post('/auth/invitations', { email: `late.${Date.now()}@uc.test`, role: 'user' }));
    const task = data(await team.owner.post('/tasks', { title: 'Still here' }));

    expect(await runOrganizations(db, ['suspend', organizationId])).toMatch(/suspended/);

    const refused = [
      await team.owner.get('/tasks'),
      await team.anonymous.post('/auth/login', { email: me.email, password: 'Password123' }),
      await team.anonymous.post('/auth/refresh', { refreshToken: session.refresh_token }),
      await team.anonymous.post(`/auth/invitations/token/${invited.token}/accept`, { firstName: 'Late', lastName: 'Comer', password: 'Password123' }),
    ];
    expect(refused.map((answer) => [answer.status, errorCode(answer)])).toEqual(refused.map(() => [403, 'AUTH_ORGANIZATION_SUSPENDED']));
    expect((await other.owner.get('/tasks')).status).toBe(200);
    // A wrong password says no more than it ever did.
    expect(errorCode(await team.anonymous.post('/auth/login', { email: me.email, password: 'Wrong12345' }))).toBe('AUTH_INVALID_CREDENTIALS');

    expect(await runOrganizations(db, ['list'])).toMatch(new RegExp(`${organizationId}  SUSPENDED  3 people`));
    expect(await runOrganizations(db, ['resume', organizationId])).toMatch(/open/);
    const tasks = data<any[]>(await team.owner.get('/tasks'));
    expect(tasks.map((row) => row.id)).toContain(task.id);
  });

  it('says how it is used rather than guessing', async () => {
    await expect(runOrganizations(db, ['suspend', 'Acme'])).rejects.toThrow(/Usage/);
    await expect(runOrganizations(db, ['delete', organizationId])).rejects.toThrow(/Usage/);
    await expect(runOrganizations(db, ['suspend', '00000000-0000-4000-8000-000000000000'])).rejects.toThrow(/No organization/);
  });
});

describe('A token already in somebody’s hands', () => {
  // The other team, last in the file: registering a team for each would meet the sign-up limit.
  const refusal = async (client: Client) => {
    const answer = await client.get('/tasks');
    return [answer.status, errorCode(answer)];
  };

  it('carries the role its owner has now, not the one it was issued with', async () => {
    const managerId = data(await other.manager.get('/auth/me')).id;
    expect((await other.manager.post('/projects', { name: 'Allowed' })).status).toBe(201);
    await db.query("UPDATE users SET role = 'viewer' WHERE id = $1", [managerId]);
    expect((await other.manager.post('/projects', { name: 'Refused' })).status).toBe(403);
  });

  it('stops working the moment its owner is deactivated', async () => {
    const managerId = data(await other.manager.get('/auth/me')).id;
    expect((await other.owner.post(`/users/${managerId}/deactivate`)).status).toBeLessThan(300);
    expect(await refusal(other.manager)).toEqual([403, 'AUTH_ACCOUNT_INACTIVE']);
  });

  it('does not outlive the password it was issued under, while the new session goes on', async () => {
    const changed = await other.employee.post('/auth/change-password', { currentPassword: 'Password123', newPassword: 'Another1234' });
    expect(await refusal(other.employee)).toEqual([401, 'AUTH_SESSION_EXPIRED']);
    expect((await clientFor(app, data(changed).access_token).get('/tasks')).status).toBe(200);
  });
});
