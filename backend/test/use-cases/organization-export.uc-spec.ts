/** The owner takes the organization's whole record away, without what people were promised stays theirs. */
import { INestApplication } from '@nestjs/common';
import { inflateRawSync } from 'node:zlib';
import { DataSource } from 'typeorm';
import { ATTACHMENT_STORE, AttachmentStore } from '../../src/operations/attachment-store';
import { bootApp, buildTeam, Client, data, Team } from './app';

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

/** Every entry of a ZIP, read through its central directory as any unpacker does. */
const unzip = (zip: Buffer) => {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  const entries = new Map<string, Buffer>();
  for (let index = 0, at = zip.readUInt32LE(end + 16); index < zip.readUInt16LE(end + 10); index += 1) {
    const [method, size, nameLength, extra, comment, header] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt16LE(at + 28), zip.readUInt16LE(at + 30), zip.readUInt16LE(at + 32), zip.readUInt32LE(at + 42)];
    const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
    const bytes = zip.subarray(start, start + size);
    entries.set(zip.toString('utf8', at + 46, at + 46 + nameLength), method ? inflateRawSync(bytes) : bytes);
    at += 46 + nameLength + extra + comment;
  }
  return entries;
};

const download = async (client: Client) => {
  const response = await client.post('/organization-export').buffer(true).parse((stream, done) => {
    const chunks: Buffer[] = [];
    stream.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    stream.on('end', () => done(null, Buffer.concat(chunks)));
  });
  return { response, entries: response.status === 200 ? unzip(response.body) : new Map<string, Buffer>() };
};

/** The smallest PNG. */
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

it('is refused to everybody but the owner', async () => {
  for (const client of [team.manager, team.anonymous]) expect((await download(client)).response.status).toBeGreaterThanOrEqual(401);
});

it('holds the work and the files of this organization only, and none of what is private', async () => {
  const database = app.get(DataSource);
  const organizationId = (await database.query('SELECT organization_id FROM users WHERE id = $1', [data(await team.owner.get('/auth/profile')).id]))[0]?.organization_id;
  expect(organizationId).toBeDefined();

  await team.owner.post('/projects', { name: 'Шинэ цех' });
  await other.owner.post('/projects', { name: 'Their secret project' });
  // More rows than one batch, so that reading on from the last id is tried too.
  await database.query(`INSERT INTO work_tasks (title, organization_id) SELECT 'Task ' || n, $1 FROM generate_series(1, 2300) n`, [organizationId]);
  await database.query(`INSERT INTO work_tasks (title, organization_id, "deletedAt") VALUES ('In the trash', $1, now())`, [organizationId]);
  await team.manager.post('/notes', { title: 'Asking for a raise' });
  await team.manager.post('/daily-goals', { title: 'Call the clinic' });

  const idea = data(await team.manager.post('/ideas', { title: '=HYPERLINK("x")', description: 'Better shelves' }));
  const attached = [];
  for (const name of ['before.png', 'lost.png']) {
    attached.push(data(await team.manager.upload('/attachments', png, name, { ownerType: 'idea', ownerId: idea.id, kind: 'evidence' })));
  }
  const [{ storage_key: lost }] = await database.query('SELECT storage_key FROM attachments WHERE id = $1', [attached[1].id]);
  await app.get<AttachmentStore>(ATTACHMENT_STORE).remove(lost);

  const { response, entries } = await download(team.owner);
  expect(response.status).toBe(200);
  expect(response.headers['content-type']).toBe('application/zip');

  const everything = [...entries].map(([name, bytes]) => (name.startsWith('files/') && !name.endsWith('.csv') ? '' : bytes.toString())).join('\n');
  for (const absent of ['Their secret project', 'In the trash', 'Asking for a raise', 'Call the clinic', '$2b$']) expect(everything).not.toContain(absent);
  expect([...entries.keys()].some((name) => /notes|sus_responses|daily_goals/.test(name))).toBe(false);

  const csv = (table: string) => entries.get(`data/${table}.csv`)!.toString();
  expect(csv('projects')).toContain('Шинэ цех');
  expect(csv('projects').charCodeAt(0)).toBe(0xfeff);
  expect(new Set(csv('work_tasks').match(/"Task \d+"/g)).size).toBe(2300);
  expect(csv('ideas')).toContain(`"'=HYPERLINK(""x"")"`);
  expect(csv('organizations').trim().split('\n')).toHaveLength(2);

  expect(entries.get(`files/${attached[0].id}-before.png`)).toEqual(png);
  expect(entries.get('files/index.csv')!.toString()).toMatch(/lost\.png","idea","[^"]+","missing"/);

  await new Promise((resolve) => setTimeout(resolve, 300));
  expect(data<any[]>(await team.owner.get('/audit-log')).some((entry) => entry.module === 'organization-export')).toBe(true);
});
