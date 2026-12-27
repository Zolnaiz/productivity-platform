/** What a person writes only for themself never reaches the log the organization's owner reads. */
import { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { bootApp, buildTeam, data, Team } from './app';

let app: INestApplication;
let team: Team;

beforeAll(async () => {
  app = await bootApp();
  team = await buildTeam(app);
});

afterAll(async () => {
  await app?.close();
});

it('names the fields of a private record and never its words, in old entries too', async () => {
  expect((await team.manager.post('/notes', { title: 'Asking for a raise', content: 'Private thoughts' })).status).toBe(201);
  expect((await team.manager.post('/daily-goals', { title: 'Call the clinic' })).status).toBe(201);
  expect((await team.owner.post('/departments', { name: 'Workshop' })).status).toBe(201);

  // Entries are written after the answer is sent.
  await new Promise((resolve) => setTimeout(resolve, 300));
  const database = app.get(DataSource);
  await database.query(
    `INSERT INTO audit_log_entries (organization_id, module, action, method, route, status_code, changes, before_values)
     SELECT organization_id, 'notes', 'updated', 'PATCH', '/api/notes/:id', 200, $1, $1 FROM audit_log_entries WHERE module = 'notes' ORDER BY created_at DESC LIMIT 1`,
    [JSON.stringify({ fields: ['title'], values: { title: 'Written before the rule' } })],
  );

  const entries = data<any[]>(await team.owner.get('/audit-log'));
  const text = JSON.stringify(entries);
  for (const word of ['Asking for a raise', 'Private thoughts', 'Call the clinic', 'Written before the rule']) expect(text).not.toContain(word);
  expect(entries.filter((entry) => entry.module === 'notes')).toHaveLength(2);
  expect(text).toContain('Workshop');

  const stored = await database.query(`SELECT changes FROM audit_log_entries WHERE module = 'daily-goals' ORDER BY created_at`);
  expect(stored.at(-1).changes.values).toEqual({ title: '[private]' });
});
