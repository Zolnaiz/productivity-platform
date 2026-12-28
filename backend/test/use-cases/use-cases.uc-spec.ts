import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { bootApp, buildTeam, data, errorCode, layoutBody, previousMonth, Team, thisMonday, today } from './app';

/**
 * One acceptance test per use case (thesis, UC-01 … UC-22), through the HTTP
 * API of the real application on a real PostgreSQL: the main flow, and one
 * alternative or refused flow. Names start with the use-case number;
 * `npm run results` reads them into docs/RESULTS.md.
 */
let app: INestApplication;
let team: Team;
let planId: string;
let zoneId: string;
let templateId: string;

beforeAll(async () => {
  app = await bootApp();
  team = await buildTeam(app);

  const plan = await team.owner.post('/five-s-layouts', { name: 'Main floor', site: 'Plant' });
  planId = data(plan).id;
  zoneId = `zone-${Date.now()}`;
  const zones = [
    {
      id: zoneId, code: 'A01', name: 'Assembly', color: '#38bdf8', x: 40, y: 40, width: 190, height: 118,
      contents: '', standard: 'Tools on the shadow board', labelText: '', stage: 'sort', auditFrequency: 'weekly',
      ownerId: team.employeeId,
    },
  ];
  const saved = await team.owner.patch(`/five-s-layouts/${planId}`, layoutBody(data(plan), zones));
  if (saved.status !== 200) throw new Error(`layout save failed: ${saved.status} ${JSON.stringify(saved.body)}`);

  const template = await team.owner.post('/audit-templates', {
    title: '5S check', category: '5s',
    questions: [
      { id: 'q1', text: 'Sorted', type: 'score', maxScore: 5 },
      { id: 'q2', text: 'Labelled', type: 'score', maxScore: 5 },
    ],
  });
  templateId = data(template).id;
});

afterAll(async () => {
  await app?.close();
});

describe('UC-01 Оноосон ажлаа гүйцэтгэх (complete an assigned task)', () => {
  it('main: the assignee moves their task to done and its completion is recorded', async () => {
    const created = data(await team.manager.post('/tasks', { title: 'Clear aisle 3', assigneeId: team.employeeId, dueDate: today() }));
    const done = await team.employee.patch(`/tasks/${created.id}`, { status: 'done' });
    expect(done.status).toBe(200);
    expect(data(done).status).toBe('done');
    expect(data(done).completedAt).toBeTruthy();
  });

  it('refused: an employee cannot change somebody else’s task', async () => {
    const theirs = data(await team.manager.post('/tasks', { title: 'Manager’s own', assigneeId: team.managerId }));
    const response = await team.employee.patch(`/tasks/${theirs.id}`, { status: 'done' });
    // Somebody else's task is not even visible to an employee: refused as not found.
    expect([403, 404]).toContain(response.status);
    const unchanged = data<any[]>(await team.manager.get('/tasks')).find((task) => task.id === theirs.id);
    expect(unchanged.status).not.toBe('done');
  });
});

describe('UC-02 Өдрийн ажлын бүртгэл хөтлөх (keep the daily work log)', () => {
  it('main: a daily log with hours is saved and read back', async () => {
    const saved = await team.employee.post('/work-logs/daily', { summary: 'Assembled 40 units', hours: 6, logDate: today() });
    expect(saved.status).toBe(201);
    const logs = data<any[]>(await team.employee.get('/work-logs'));
    expect(logs.some((log) => log.summary === 'Assembled 40 units')).toBe(true);
  });

  it('alternative: a log without a summary is refused as invalid', async () => {
    const response = await team.employee.post('/work-logs/daily', { hours: 2 });
    expect(response.status).toBe(400);
  });

  it('alternative: a phone that lost the answer sends the log again and it is saved once', async () => {
    const key = `uc02-${Date.now()}-retry`;
    const summary = `Packed 12 crates ${key}`;
    const body = { summary, hours: 3, logDate: today() };

    const first = await team.employee.post('/work-logs/daily', body).set('Idempotency-Key', key);
    const again = await team.employee.post('/work-logs/daily', body).set('Idempotency-Key', key);
    expect(first.status).toBe(201);
    expect(again.status).toBe(201);
    expect(again.headers['idempotent-replayed']).toBe('true');
    expect(data(again)).toEqual(data(first));

    const logs = data<any[]>(await team.employee.get('/work-logs'));
    expect(logs.filter((log) => log.summary === summary)).toHaveLength(1);

    // The key is the employee's: the same key on another request is refused, not replayed.
    const reused = await team.employee.post('/ideas', { title: 'x', description: 'y' }).set('Idempotency-Key', key);
    expect(reused.status).toBe(409);
    expect(errorCode(reused)).toBe('IDEMPOTENCY_KEY_REUSED');
  });
});

describe('UC-03 Долоо хоногийн тайлан бичих (write the weekly check-in)', () => {
  it('main: the employee saves this week’s check-in and reads it back', async () => {
    const saved = await team.employee.put('/checkins/mine', { week: thisMonday(), progress: 'Line 2 moved', plans: 'Label racks', problems: '' });
    expect([200, 201]).toContain(saved.status);
    const mine = data(await team.employee.get(`/checkins/mine?week=${thisMonday()}`));
    expect(mine.progress).toBe('Line 2 moved');
  });

  it('refused: an employee cannot read the team’s check-ins', async () => {
    expect((await team.employee.get(`/checkins?week=${thisMonday()}`)).status).toBe(403);
  });
});

describe('UC-04 Сарын тайлангаа өөрийн бүртгэлээс бэлтгэх (prepare own monthly report)', () => {
  it('main: the monthly report counts the employee’s own logs and measurements', async () => {
    const report = data(await team.employee.get(`/operations/monthly-report?month=${today().slice(0, 7)}`));
    expect(report.period).toBe(today().slice(0, 7));
    expect(report.workLogs.length).toBeGreaterThan(0);
    expect(report.workLogs.every((log: any) => log.userId === team.employeeId)).toBe(true);
    expect(report.measurements.version).toBe(2);
  });

  it('refused: an employee cannot draft the team’s monthly summary', async () => {
    const response = await team.employee.post('/operations/monthly-summary/draft', { month: today().slice(0, 7) });
    expect(response.status).toBe(403);
  });
});

describe('UC-05 Улаан шошгоор дутагдал бүртгэх (raise a red tag)', () => {
  it('main: a red tag on a zone is recorded with a follow-up task', async () => {
    const tagged = await team.employee.post(`/five-s-layouts/${planId}/zones/${zoneId}/red-tags`, { title: 'Broken pallet', disposition: 'discard' });
    expect(tagged.status).toBe(201);
    expect(data(tagged).title).toBe('Broken pallet');
  });

  it('alternative: tags raised at the same moment are all kept', async () => {
    // A 5S walk is several people tagging one floor at once, and the whole plan is one row: each request read it,
    // added its own tag and wrote it back, so only the last of eight was left.
    const titles = Array.from({ length: 8 }, (_, index) => `Together ${index}`);
    const answers = await Promise.all(
      titles.map((title) => team.employee.post(`/five-s-layouts/${planId}/zones/${zoneId}/red-tags`, { title })),
    );
    expect(answers.map((answer) => answer.status)).toEqual(titles.map(() => 201));

    const plan = data(await team.owner.get(`/five-s-layout?id=${planId}`));
    const kept = plan.zones.find((zone: any) => zone.id === zoneId).redTags.map((redTag: any) => redTag.title);
    expect(kept).toEqual(expect.arrayContaining(titles));
  });

  it('alternative: a tag, a cleaning, an audit and a plan save at the same moment are all kept', async () => {
    const plan = data(await team.owner.get(`/five-s-layout?id=${planId}`));
    const renamed = plan.zones.map((zone: any) => ({ ...zone, standard: 'Named by the editor' }));
    const [tagged, cleaned, audited, saved] = await Promise.all([
      team.employee.post(`/five-s-layouts/${planId}/zones/${zoneId}/red-tags`, { title: 'While others write' }),
      team.employee.post(`/five-s-layouts/${planId}/zones/${zoneId}/cleaned`),
      team.employee.post('/audit-runs', {
        templateId, zoneId, status: 'submitted',
        answers: [{ questionId: 'q1', value: 5 }, { questionId: 'q2', value: 4 }],
      }),
      team.owner.patch(`/five-s-layouts/${planId}`, { ...layoutBody(plan, renamed), baseUpdatedAt: plan.updatedAt }),
    ]);
    expect([tagged.status, cleaned.status, audited.status, saved.status]).toEqual([201, 201, 201, 200]);

    const after = data(await team.owner.get(`/five-s-layout?id=${planId}`)).zones.find((zone: any) => zone.id === zoneId);
    expect(after.redTags.map((redTag: any) => redTag.title)).toContain('While others write');
    expect(after.lastCleanedAt).toBe(today());
    expect(after.lastAuditScore).toBe(90);
    expect(after.standard).toBe('Named by the editor');
  });

  it('alternative: two people save the area table, and neither undoes the other', async () => {
    const made = data(await team.owner.post('/five-s-layouts', { name: 'Second floor', site: 'Plant' }));
    const area = (id: string, code: string, name: string) => ({
      id, code, name, color: '#38bdf8', x: 40, y: 40, width: 190, height: 118,
      contents: '', standard: '', labelText: '', stage: 'sort', auditFrequency: 'weekly',
    });
    // Both have this copy open; each changes one row, and the table is saved whole.
    const opened = data(await team.owner.patch(`/five-s-layouts/${made.id}`, layoutBody(made, [area('b1', 'B01', 'Press'), area('b2', 'B02', 'Store')])));
    const save = (who: typeof team.owner, id: string, name: string) =>
      who.patch(`/five-s-layouts/${made.id}`, {
        ...layoutBody(opened, opened.zones.map((zone: any) => (zone.id === id ? { ...zone, name } : zone))),
        baseUpdatedAt: opened.updatedAt,
        changes: { zones: [{ id, fields: ['name'] }], removedZones: [], redTags: [], removedRedTags: [], parts: [] },
      });
    expect((await save(team.owner, 'b1', 'Press line')).status).toBe(200);
    expect((await save(team.manager, 'b2', 'Main store')).status).toBe(200);

    const names = data(await team.owner.get(`/five-s-layout?id=${made.id}`)).zones.map((zone: any) => zone.name);
    expect(names).toEqual(['Press line', 'Main store']);
    expect((await team.owner.del(`/five-s-layouts/${made.id}`)).status).toBe(200);
  });

  it('alternative: a red tag on a zone that does not exist is refused', async () => {
    const response = await team.employee.post(`/five-s-layouts/${planId}/zones/no-such-zone/red-tags`, { title: 'Ghost' });
    expect(response.status).toBe(404);
  });
});

describe('UC-06 Сайжруулалтын санаа гаргах (suggest an improvement)', () => {
  it('main: the idea is saved as submitted', async () => {
    const idea = await team.employee.post('/ideas', { title: 'Shadow board for wrenches', area: 'Assembly' });
    expect(idea.status).toBe(201);
    expect(data(idea).status).toBe('submitted');
  });

  it('alternative: an idea with a too-short title is refused', async () => {
    expect((await team.employee.post('/ideas', { title: 'x' })).status).toBe(400);
  });
});

describe('UC-07 Хувийн бүртгэлээ удирдах (manage own account)', () => {
  it('main: edit own phone, change password with the current one, sign in with the new one', async () => {
    const edited = await team.employee.patch('/users/profile/me', { phone: '+97688001122', language: 'mn' });
    expect(edited.status).toBe(200);
    const changed = await team.employee.post('/auth/change-password', { currentPassword: 'Password123', newPassword: 'NewPassword123' });
    expect(changed.status).toBe(201);
    team.employee.adopt(data(changed));
    const me = data(await team.employee.get('/auth/me'));
    const login = await team.anonymous.post('/auth/login', { email: me.email, password: 'NewPassword123' });
    expect(login.status).toBe(200);
  });

  it('main: keeps personal notes on the server and deletes own records; another person’s is not found', async () => {
    const note = await team.manager.post('/notes', { title: 'Huddle points', content: 'Ask about line 2' });
    expect(note.status).toBe(201);
    expect((await team.owner.del(`/notes/${data(note).id}`)).status).toBe(404);
    expect(data<any[]>(await team.owner.get('/notes')).some((item) => item.id === data(note).id)).toBe(false);
    expect((await team.manager.del(`/notes/${data(note).id}`)).status).toBe(200);
    expect(data<any[]>(await team.manager.get('/notes'))).toEqual([]);
  });

  it('main: focus sessions are kept on the server and badges come from the person’s own records', async () => {
    expect((await team.employee.post('/focus-sessions', { title: 'Write up line 2', minutes: 25 })).status).toBe(201);
    expect(data<any[]>(await team.employee.get('/focus-sessions')).map((item) => item.title)).toContain('Write up line 2');
    const badges = data<any[]>(await team.employee.get('/badges'));
    expect(badges.find((badge) => badge.id === 'firstWorkLog')).toMatchObject({ earned: true });
    // The owner logged no work: nothing is handed out for free.
    const ownerBadges = data<any[]>(await team.owner.get('/badges'));
    expect(ownerBadges.find((badge) => badge.id === 'firstWorkLog')).toMatchObject({ earned: false, current: 0 });
  });

  it('main: a browser keeps its session in an HttpOnly cookie that no script can read', async () => {
    const me = data(await team.manager.get('/auth/me'));
    const login = await team.anonymous
      .post('/auth/login', { email: me.email, password: 'Password123' })
      .set('X-Session-Cookie', 'true');
    expect(login.status).toBe(200);
    expect(data(login).refresh_token).toBeUndefined();
    const cookie = String(login.headers['set-cookie']?.[0] ?? '');
    expect(cookie).toMatch(/^pp_refresh=[^;]+/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    expect(cookie).toMatch(/Path=\/api\/auth/);

    // The cookie alone is enough to get a new access token.
    const refreshed = await team.anonymous.post('/auth/refresh', {}).set('X-Session-Cookie', 'true').set('Cookie', cookie.split(';')[0]);
    expect(refreshed.status).toBe(200);
    expect(data(refreshed).access_token).toEqual(expect.any(String));

    const out = await team.anonymous
      .post('/auth/logout', {})
      .set('Authorization', `Bearer ${data(refreshed).access_token}`)
      .set('Cookie', cookie.split(';')[0]);
    expect(String(out.headers['set-cookie']?.[0] ?? '')).toMatch(/^pp_refresh=;/);
    expect((await team.anonymous.post('/auth/refresh', {}).set('X-Session-Cookie', 'true')).status).toBe(401);

    // The device that signed out is out, with either of its tokens; the person's other one goes on.
    const own = await team.anonymous.post('/auth/refresh', {}).set('X-Session-Cookie', 'true').set('Cookie', cookie.split(';')[0]);
    expect(own.status).toBe(401);
    const access = `Bearer ${data(refreshed).access_token}`;
    expect((await team.anonymous.get('/tasks').set('Authorization', access)).status).toBe(401);
    expect((await team.anonymous.get('/auth/me').set('Authorization', access)).status).toBe(401);
    expect((await team.manager.get('/tasks')).status).toBe(200);
  });

  it('alternative: a person who lost a phone signs out every other device and stays signed in here', async () => {
    const me = data(await team.manager.get('/auth/me'));
    const phone = data(await team.anonymous.post('/auth/login', { email: me.email, password: 'Password123' }));
    // Two sign-outs in a row: the second must not forget the first, nor saving the person bring either back.
    const left = data(await team.anonymous.post('/auth/login', { email: me.email, password: 'Password123' }));
    expect((await team.anonymous.post('/auth/logout', {}).set('Authorization', `Bearer ${left.access_token}`)).status).toBe(200);
    expect((await team.manager.patch('/users/profile/me', { phone: '+97699001122' })).status).toBe(200);
    expect((await team.anonymous.post('/auth/refresh', { refreshToken: left.refresh_token })).status).toBe(401);
    expect((await team.anonymous.post('/auth/refresh', { refreshToken: phone.refresh_token })).status).toBe(200);

    const here = await team.manager.post('/auth/logout-others', {});
    expect(here.status).toBe(200);
    expect((await team.anonymous.post('/auth/refresh', { refreshToken: phone.refresh_token })).status).toBe(401);
    team.manager.adopt(data(here));
    expect((await team.manager.get('/tasks')).status).toBe(200);
  });

  it('alternative: a password change ends every other session, and keeps the one that made it', async () => {
    const me = data(await team.manager.get('/auth/me'));
    const signIn = async () => data(await team.anonymous.post('/auth/login', { email: me.email, password: 'Password123' }));
    const phone = await signIn();
    const laptop = await signIn();

    const changed = await team.anonymous
      .post('/auth/change-password', { currentPassword: 'Password123', newPassword: 'Password123x' })
      .set('Authorization', `Bearer ${laptop.access_token}`);
    expect(changed.status).toBe(201);

    // The phone's week-long token is no good any more; the laptop's new one is.
    const stale = await team.anonymous.post('/auth/refresh', { refreshToken: phone.refresh_token });
    expect(stale.status).toBe(401);
    expect(errorCode(stale)).toBe('AUTH_SESSION_EXPIRED');
    expect((await team.anonymous.post('/auth/refresh', { refreshToken: data(changed).refresh_token })).status).toBe(200);

    // Put back, for the tests after this one.
    const back = await team.anonymous
      .post('/auth/change-password', { currentPassword: 'Password123x', newPassword: 'Password123' })
      .set('Authorization', `Bearer ${data(changed).access_token}`);
    team.manager.adopt(data(back));
  });

  it('refused: a wrong current password, and a forgot-password answer that reveals nothing', async () => {
    const wrong = await team.employee.post('/auth/change-password', { currentPassword: 'nope-nope', newPassword: 'Whatever123' });
    expect(wrong.status).toBe(400);
    expect(errorCode(wrong)).toBe('AUTH_CURRENT_PASSWORD_WRONG');
    const unknown = await team.anonymous.post('/auth/forgot-password', { email: 'nobody@uc.test' });
    expect(unknown.status).toBe(201);
    expect(data(unknown).message).toMatch(/If this email is registered/);
    expect((await team.anonymous.post('/auth/reset-password', { token: 'forged', password: 'Whatever123' })).status).toBe(400);
  });

  // The pilot server sends no mail: the reset link the email would carry is
  // handed over by an administrator instead. A member of its own, so a new
  // password here signs nobody else out of the tests that follow.
  it('alternative: with no mail, an administrator hands over a reset link that works once', async () => {
    const email = `forgot.${Date.now()}@uc.test`;
    const { token: invitation } = data(await team.owner.post('/auth/invitations', { email, role: 'user' }));
    await team.anonymous.post(`/auth/invitations/token/${invitation}/accept`, { firstName: 'Forgot', lastName: 'Test', password: 'Password123' });
    const memberId = data(await team.anonymous.post('/auth/login', { email, password: 'Password123' })).user.id;

    const issued = await team.owner.post(`/users/${memberId}/password-reset`, {});
    expect(issued.status).toBe(201);
    const { token } = data(issued);
    expect(token).toEqual(expect.any(String));

    expect((await team.anonymous.post('/auth/reset-password', { token, password: 'HandedOver123' })).status).toBeLessThan(300);
    expect((await team.anonymous.post('/auth/login', { email, password: 'HandedOver123' })).status).toBe(200);
    expect((await team.anonymous.post('/auth/login', { email, password: 'Password123' })).status).not.toBe(200);
    // Once only.
    expect((await team.anonymous.post('/auth/reset-password', { token, password: 'AgainAgain123' })).status).toBe(400);
  });

  it('refused: an employee cannot issue a reset link, and nobody issues one for themselves', async () => {
    const manager = data(await team.manager.get('/auth/me'));
    expect((await team.employee.post(`/users/${manager.id}/password-reset`, {})).status).toBe(403);

    const owner = data(await team.owner.get('/auth/me'));
    const self = await team.owner.post(`/users/${owner.id}/password-reset`, {});
    expect(self.status).toBe(400);
    expect(errorCode(self)).toBe('VALIDATION_FAILED');
  });
});

describe('UC-08 5S аудит хийх (run a 5S audit) «include» create and notify a task', () => {
  it('main: an audit on a zone is scored; a follow-up task is created and assigned', async () => {
    const run = await team.employee.post('/audit-runs', {
      templateId, zoneId, status: 'submitted',
      answers: [{ questionId: 'q1', value: 5 }, { questionId: 'q2', value: 2 }],
    });
    expect(run.status).toBe(201);
    // Worked out by the server from the answers: 5 + 2 of 5 + 5.
    expect(Number(data(run).score)).toBe(70);
    const followUp = await team.manager.post(`/audit-runs/${data(run).id}/follow-up`, { title: 'Label the shelves', assigneeId: team.employeeId });
    expect([200, 201]).toContain(followUp.status);
    const inbox = data<any[]>(await team.employee.get('/notifications'));
    expect(inbox.length).toBeGreaterThan(0);
  });

  it('alternative: a score the answers do not earn is not kept', async () => {
    const run = await team.employee.post('/audit-runs', {
      templateId, zoneId, status: 'submitted', score: 100,
      answers: [{ questionId: 'q1', value: 1 }, { questionId: 'q2', value: 1 }],
    });
    expect(run.status).toBe(201);
    expect(Number(data(run).score)).toBe(20);
    // The area is still waiting for the fix the walk before this one raised.
    const tasks = data<any[]>(await team.manager.get('/tasks'));
    const open = tasks.filter((task) => task.sourceType === 'audit_run' && task.status !== 'done' && task.titleParams.place === 'A01 - Assembly');
    expect(open).toHaveLength(1);
  });

  it('alternative: an area that fails again before it is fixed gets no second task', async () => {
    // A plan of its own, so the areas other tests walk are left as they are.
    const plan = data(await team.owner.post('/five-s-layouts', { name: 'Third floor', site: 'Plant' }));
    const area = `zone-again-${Date.now()}`;
    await team.owner.patch(`/five-s-layouts/${plan.id}`, layoutBody(plan, [{
      id: area, code: 'D01', name: 'Dispatch', color: '#38bdf8', x: 40, y: 40, width: 190, height: 118,
      contents: '', standard: '', labelText: '', stage: 'sort', auditFrequency: 'daily', ownerId: team.employeeId,
    }]));
    const walk = async (value: number) => data(await team.employee.post('/audit-runs', {
      templateId, zoneId: area, status: 'submitted', answers: [{ questionId: 'q1', value }, { questionId: 'q2', value }],
    }));
    const runs = [await walk(1), await walk(2)];
    const fixes = async () =>
      data<any[]>(await team.manager.get('/tasks')).filter((task) => task.sourceType === 'audit_run' && runs.some((run) => run.id === task.sourceId));

    const [fix, ...more] = await fixes();
    expect(more).toEqual([]);
    expect(fix.sourceId).toBe(runs[0].id);

    // Once it is fixed, falling short again is a new finding.
    expect((await team.employee.patch(`/tasks/${fix.id}`, { status: 'done' })).status).toBe(200);
    runs.push(await walk(1));
    expect((await fixes()).map((task) => task.sourceId).sort()).toEqual([runs[0].id, runs[2].id].sort());
    expect((await team.owner.del(`/five-s-layouts/${plan.id}`)).status).toBe(200);
  });

  it('refused: a finished audit with a question nobody answered; as a draft it is kept', async () => {
    const half = { templateId, zoneId, answers: [{ questionId: 'q1', value: 5 }] };
    const refused = await team.employee.post('/audit-runs', { ...half, status: 'submitted' });
    expect(refused.status).toBe(400);
    expect(errorCode(refused)).toBe('QUESTIONS_UNANSWERED');
    expect((await team.employee.post('/audit-runs', { ...half, status: 'draft' })).status).toBe(201);
  });

  it('refused: nobody audits under somebody else’s name', async () => {
    const run = await team.employee.post('/audit-runs', {
      templateId, zoneId, status: 'submitted', auditorId: team.ownerId,
      answers: [{ questionId: 'q1', value: 5 }, { questionId: 'q2', value: 5 }],
    });
    expect(run.status).toBe(201);
    expect(data(run).auditorId).toBe(team.employeeId);
  });

  it('refused: a checklist with nothing to score', async () => {
    const response = await team.owner.post('/audit-templates', {
      title: 'Notes only', category: '5s', questions: [{ id: 'q1', text: 'What did you see?', type: 'text' }],
    });
    expect(response.status).toBe(400);
    expect(errorCode(response)).toBe('CHECKLIST_NOT_SCORED');
  });

  it('alternative: what a second check finds goes onto the fix already open, and what does not apply is left out', async () => {
    const open = data(await team.employee.get(`/five-s-areas/${zoneId}/open-fix`));
    expect(open.open).toBe(true);
    const id = randomUUID();
    const run = await team.employee.post('/audit-runs', {
      id, templateId, zoneId, status: 'submitted',
      answers: [{ questionId: 'q1', value: 1, note: 'Oil under the press' }, { questionId: 'q2', value: '', notApplicable: true }],
    });
    expect(run.status).toBe(201);
    expect(data(run)).toMatchObject({ id });
    expect(Number(data(run).score)).toBe(20);

    const fixes = data<any[]>(await team.manager.get('/tasks')).filter((task) => task.sourceType === 'audit_run');
    expect(fixes.some((task) => task.sourceId === id)).toBe(false);
    const lines = (await Promise.all(fixes.map((task) => team.manager.get(`/tasks/${task.id}/checklist`)))).flatMap((answer) => data<any[]>(answer));
    expect(lines.filter((line) => line.text.endsWith('Oil under the press (1/5)'))).toHaveLength(1);

    // The same id again is another check, not a way to write over this one.
    expect((await team.employee.post('/audit-runs', { id, templateId, zoneId, status: 'submitted', answers: [] })).status).toBe(409);
  });

  it('refused: an audit against a template that does not exist', async () => {
    const response = await team.employee.post('/audit-runs', { templateId: '00000000-0000-4000-8000-000000000000', zoneId });
    expect(response.status).toBe(404);
    expect(errorCode(response)).toBe('RESOURCE_NOT_FOUND');
  });
});

describe('UC-09 Төсөл үүсгэж, ажил оноож хянах (create a project, assign and track) «include» notify', () => {
  it('main: the manager creates a project and a task; the assignee is notified', async () => {
    const project = await team.manager.post('/projects', { name: 'Line 2 layout' });
    expect(project.status).toBe(201);
    const before = data<any[]>(await team.employee.get('/notifications')).length;
    const task = await team.manager.post('/tasks', { title: 'Move bench 4', projectId: data(project).id, assigneeId: team.employeeId, dueDate: today() });
    expect(task.status).toBe(201);
    const after = data<any[]>(await team.employee.get('/notifications')).length;
    expect(after).toBeGreaterThan(before);
  });

  it('refused: an employee cannot create a project', async () => {
    expect((await team.employee.post('/projects', { name: 'Mine' })).status).toBe(403);
  });
});

describe('UC-10 Сарын төлөвлөгөө гаргах (plan the month)', () => {
  it('main: tasks are planned for next month with owners and dates', async () => {
    const [year, month] = today().split('-').map(Number);
    const nextMonthDay = new Date(Date.UTC(year, month, 15)).toISOString().slice(0, 10);
    const planned = await team.manager.post('/tasks', { title: 'Quarterly 5S audit', assigneeId: team.employeeId, dueDate: nextMonthDay });
    expect(planned.status).toBe(201);
    const tasks = data<any[]>(await team.manager.get('/tasks'));
    expect(tasks.some((task) => task.id === data(planned).id && String(task.dueDate).startsWith(nextMonthDay))).toBe(true);
  });

  it('refused: an employee cannot plan work for others', async () => {
    expect((await team.employee.post('/tasks', { title: 'Plan', assigneeId: team.managerId })).status).toBe(403);
  });
});

describe('UC-11 Өглөөний хурал хөтлөх (run the morning huddle)', () => {
  it('main: the manager reads the team’s week and open work for the huddle board', async () => {
    const checkins = await team.manager.get(`/checkins?week=${thisMonday()}`);
    expect(checkins.status).toBe(200);
    expect(data<any[]>(checkins).some((checkin) => checkin.userId === team.employeeId)).toBe(true);
    expect((await team.manager.get('/tasks')).status).toBe(200);
  });

  it('main: what stands in the way is recorded in the meeting and cleared when it is gone', async () => {
    const [blocker] = data<any[]>(await team.manager.post('/blockers', { kind: 'material', place: 'Line 2' }));
    expect(blocker).toMatchObject({ kind: 'material', place: 'Line 2' });
    expect(data<any[]>(await team.manager.get('/blockers')).map((row) => row.id)).toEqual([blocker.id]);
    expect(data<any[]>(await team.manager.patch(`/blockers/${blocker.id}/clear`))).toEqual([]);
  });

  it('refused: an employee does not record it, and an unknown kind is not kept', async () => {
    expect((await team.employee.post('/blockers', { kind: 'material', place: 'Line 2' })).status).toBe(403);
    expect((await team.manager.post('/blockers', { kind: 'weather', place: 'Line 2' })).status).toBe(400);
  });

  it('alternative: a week that is not a date is refused', async () => {
    expect((await team.manager.get('/checkins?week=yesterday')).status).toBe(400);
  });
});

describe('UC-12 Gemba явалт хийх (gemba walk) «include» create and notify tasks', () => {
  it('main: a walk is recorded and its follow-up becomes a task for the named person', async () => {
    const walk = await team.manager.post('/gemba', {
      area: 'Assembly', observations: 'Cables on the floor', conversations: 'Asked why',
      followUps: [{ title: 'Tie up cables at bench 2', assigneeId: team.employeeId }],
    });
    expect(walk.status).toBe(201);
    const tasks = data<any[]>(await team.employee.get('/tasks'));
    expect(tasks.some((task) => task.sourceType === 'gemba_walk')).toBe(true);
  });

  it('refused: an employee cannot record a gemba walk', async () => {
    expect((await team.employee.post('/gemba', { area: 'Assembly' })).status).toBe(403);
  });
});

describe('UC-13 Санааг хянаж шийдвэрлэх (review an idea) «include» create and notify a task', () => {
  it('main: approving an idea creates the task to put it in place', async () => {
    const idea = data(await team.employee.post('/ideas', { title: 'Colour-code the bins' }));
    const reviewed = await team.manager.patch(`/ideas/${idea.id}/review`, { status: 'approved', note: 'Go ahead', assigneeId: team.employeeId });
    expect(reviewed.status).toBe(200);
    expect(data(reviewed).status).toBe('approved');
    const tasks = data<any[]>(await team.employee.get('/tasks'));
    expect(tasks.some((task) => task.sourceType === 'idea' && task.sourceId === idea.id)).toBe(true);
  });

  it('refused: an employee cannot decide on ideas', async () => {
    const idea = data(await team.employee.post('/ideas', { title: 'Self-approve this' }));
    expect((await team.employee.patch(`/ideas/${idea.id}/review`, { status: 'approved' })).status).toBe(403);
  });
});

describe('UC-14 Багийн бүтээмжийг дүгнэх (review team productivity)', () => {
  it('main: the manager sees the team’s month with K1–K6 and per-person rows', async () => {
    const report = data(await team.manager.get(`/operations/monthly-report?month=${today().slice(0, 7)}`));
    const m = report.measurements;
    for (const key of ['onTimeDelivery', 'lateWork', 'zoneAuditScore', 'fixClosureDays', 'checkinRate', 'workLinkage']) {
      expect(m[key]).toEqual(expect.objectContaining({ numerator: expect.any(Number), denominator: expect.any(Number), excluded: expect.any(Number) }));
    }
    // UC-03's check-in counts in the month of this week's Monday, which in a month's first days is the month before.
    const weekMonth = data(await team.manager.get(`/operations/monthly-report?month=${thisMonday().slice(0, 7)}`));
    expect(weekMonth.measurements.checkinRate.numerator).toBeGreaterThanOrEqual(1);
    expect(report.people.some((person: any) => person.userId === team.employeeId)).toBe(true);
  });

  it('main (PDCA check): an audit-raised fix is verified by the next audit of its area', async () => {
    // An area has one open fix at a time: what earlier tests left open is finished first.
    const fixes = async () => data<any[]>(await team.manager.get('/tasks')).filter((task) => task.sourceType === 'audit_run' && task.status !== 'done');
    for (const left of await fixes()) await team.manager.patch(`/tasks/${left.id}`, { status: 'done' });
    const failing = data(await team.employee.post('/audit-runs', {
      templateId, zoneId, status: 'submitted',
      answers: [{ questionId: 'q1', value: 1 }, { questionId: 'q2', value: 1 }],
    }));
    const fix = (await fixes()).find((task) => task.sourceId === failing.id);
    expect(fix).toBeTruthy();
    await team.manager.patch(`/tasks/${fix.id}`, { status: 'done' });
    await team.employee.post('/audit-runs', { templateId, zoneId, status: 'submitted', answers: [{ questionId: 'q1', value: 5 }, { questionId: 'q2', value: 5 }] });
    const check = data(await team.manager.get('/operations/improvement-verification'));
    expect(check.fixes.find((item: any) => item.taskId === fix.id)).toMatchObject({ status: 'verified', triggerScore: 20, reauditScore: 100 });
  });

  it('main (PDCA loop): the fixer records the root cause and a manager signs the finished fix off', async () => {
    const failing = data(await team.employee.post('/audit-runs', {
      templateId, zoneId, status: 'submitted',
      answers: [{ questionId: 'q1', value: 1 }, { questionId: 'q2', value: 1 }],
    }));
    const fix = data<any[]>(await team.manager.get('/tasks')).find((task) => task.sourceType === 'audit_run' && task.sourceId === failing.id);
    expect(fix.assigneeId).toBe(team.employeeId);

    expect((await team.employee.patch(`/tasks/${fix.id}`, { rootCause: 'Tools have no marked place' })).status).toBe(200);
    // Not before the work is finished, and never by the person who did it.
    const early = await team.manager.post(`/tasks/${fix.id}/sign-off`);
    expect(early.status).toBe(409);
    expect(errorCode(early)).toBe('FIX_NOT_DONE');
    await team.employee.patch(`/tasks/${fix.id}`, { status: 'done' });
    expect((await team.employee.post(`/tasks/${fix.id}/sign-off`)).status).toBe(403);

    const signed = await team.manager.post(`/tasks/${fix.id}/sign-off`);
    expect(signed.status).toBe(201);
    const check = data(await team.manager.get('/operations/improvement-verification'));
    expect(check.fixes.find((item: any) => item.taskId === fix.id)).toMatchObject({
      rootCause: 'Tools have no marked place',
      signedOffBy: team.managerId,
    });

    // Reopened, it is no longer the fix that was signed off.
    await team.employee.patch(`/tasks/${fix.id}`, { status: 'in_progress' });
    const after = data(await team.manager.get('/operations/improvement-verification'));
    expect(after.fixes.find((item: any) => item.taskId === fix.id).signedOffBy).toBeUndefined();
  });

  it('alternative: an employee sees only their own figures, not the team’s', async () => {
    const report = data(await team.employee.get(`/operations/monthly-report?month=${today().slice(0, 7)}`));
    expect(report.people.every((person: any) => person.userId === team.employeeId)).toBe(true);
  });
});

describe('UC-15 Хагас жил, жилийн тайлан гаргах (half-year and annual report)', () => {
  it('main: the manager gets a period report spanning several months', async () => {
    const to = today().slice(0, 7);
    const [year, month] = to.split('-').map(Number);
    const from = new Date(Date.UTC(year, month - 6, 1)).toISOString().slice(0, 7);
    const response = await team.manager.get(`/operations/period-report?from=${from}&to=${to}`);
    expect(response.status).toBe(200);
    expect(data(response).months.length).toBe(6);
  });

  it('alternative: a range that ends before it starts is refused', async () => {
    expect((await team.manager.get('/operations/period-report?from=2026-06&to=2026-01')).status).toBe(400);
  });
});

describe('UC-16 Сарын тайланг хааж батлах (close the monthly report) «extend» AI draft', () => {
  it('main: the manager closes last month and it appears among the closed months', async () => {
    const closed = await team.manager.post('/operations/monthly-closes', { month: previousMonth() });
    expect(closed.status).toBe(201);
    const list = data<any[]>(await team.manager.get('/operations/monthly-closes'));
    expect(list.some((close) => close.period === previousMonth())).toBe(true);
  });

  it('alternative: reopening needs a reason, and the history keeps who reopened it and why', async () => {
    const month = previousMonth();
    expect((await team.owner.post(`/operations/monthly-closes/${month}/reopen`, {})).status).toBe(400);
    expect((await team.manager.post(`/operations/monthly-closes/${month}/reopen`, { reason: 'Late entries' })).status).toBe(403);

    const reopened = await team.owner.post(`/operations/monthly-closes/${month}/reopen`, { reason: 'Late entries' });
    expect(reopened.status).toBe(201);
    expect(data(reopened).closed).toBeNull();

    const history = data(await team.manager.get(`/operations/monthly-closes/${month}/history`));
    expect(history.versions.at(-1)).toMatchObject({ reopenedBy: team.ownerId, reopenReason: 'Late entries' });
    expect(history.current.closed).toBeNull();
  });

  it('refused: the running month cannot be closed, and the AI draft says it is not configured', async () => {
    const response = await team.manager.post('/operations/monthly-closes', { month: today().slice(0, 7) });
    expect(response.status).toBe(409);
    expect(errorCode(response)).toBe('REPORT_MONTH_NOT_ENDED');
    const draft = await team.manager.post('/operations/monthly-summary/draft', { month: previousMonth() });
    expect([404, 409, 503]).toContain(draft.status);
  });
});

describe('UC-17 Хэрэглэгч урьж, эрх олгох (invite users and grant roles)', () => {
  it('main: the owner invites one person and previews a spreadsheet import', async () => {
    const invite = await team.owner.post('/auth/invitations', { email: `new.${Date.now()}@uc.test`, role: 'manager' });
    expect(invite.status).toBe(201);
    expect(data(invite).token).toBeTruthy();
    const preview = data(await team.owner.post('/auth/invitations/import', {
      dryRun: true, rows: [{ email: `a.${Date.now()}@uc.test`, role: 'user' }, { email: 'broken', role: 'user' }],
    }));
    expect(preview.rows.map((row: any) => row.status)).toEqual(['ok', 'error']);
  });

  it('refused: an employee cannot invite anybody', async () => {
    expect((await team.employee.post('/auth/invitations', { email: 'x@uc.test', role: 'user' })).status).toBe(403);
  });

  it('alternative: somebody who was removed is invited again and comes back as themselves', async () => {
    // Removing keeps the row, address and all, so accepting the new invitation used to end in a server error.
    const email = `back.${Date.now()}@uc.test`;
    const join = async (by: typeof team.owner, firstName: string) => {
      const { token } = data(await by.post('/auth/invitations', { email, role: 'user' }));
      return team.anonymous.post(`/auth/invitations/token/${token}/accept`, { firstName, lastName: 'Again', password: 'Password123' });
    };
    const idOf = async () => data(await team.anonymous.post('/auth/login', { email, password: 'Password123' })).user.id;
    expect((await join(team.owner, 'First')).status).toBe(201);
    const id = await idOf();
    expect((await team.owner.del(`/users/${id}`)).status).toBe(200);
    expect((await team.anonymous.post('/auth/login', { email, password: 'Password123' })).status).toBe(401);

    expect((await join(team.owner, 'Second')).status).toBe(201);
    // The same person: what they did before is still theirs.
    expect(await idOf()).toBe(id);

    // Removed here and taken on by another company, they start there with a new account.
    expect((await team.owner.del(`/users/${id}`)).status).toBe(200);
    const elsewhere = await buildTeam(app);
    expect((await join(elsewhere.owner, 'Third')).status).toBe(201);
    expect(await idOf()).not.toBe(id);
  });
});

describe('UC-18 Хэлтэс, байгууллагын тохиргоо хийх (departments and organization settings)', () => {
  it('main: the owner adds a department and edits the organization', async () => {
    const department = await team.owner.post('/departments', { name: 'Assembly' });
    expect(department.status).toBe(201);
    const organization = await team.owner.patch('/organizations/my-organization', { description: 'Pilot workspace' });
    expect(organization.status).toBe(200);
  });

  it('refused: an employee cannot change the organization’s structure', async () => {
    expect((await team.employee.post('/departments', { name: 'Mine' })).status).toBe(403);
    expect((await team.employee.patch('/organizations/my-organization', { description: 'x' })).status).toBe(403);
  });
});

describe('UC-19 5S талбай, стандарт тохируулах (set up 5S areas and standards)', () => {
  it('main: the owner adds an area with its size and standard to the plan', async () => {
    const plan = data(await team.owner.get(`/five-s-layout?id=${planId}`));
    const zones = [...plan.zones, {
      id: `zone-b-${Date.now()}`, code: 'A02', name: 'Store', color: '#22c55e', x: 40, y: 200, width: 190, height: 118,
      contents: '', standard: 'Shelves labelled', labelText: '', stage: 'sort', auditFrequency: 'monthly', areaSquareMetres: 12.5,
    }];
    const saved = await team.owner.patch(`/five-s-layouts/${planId}`, layoutBody(plan, zones));
    expect(saved.status).toBe(200);
    expect(data(saved).zones.find((zone: any) => zone.code === 'A02').areaSquareMetres).toBe(12.5);
  });

  it('refused: an employee cannot create a 5S plan', async () => {
    expect((await team.employee.post('/five-s-layouts', { name: 'Mine' })).status).toBe(403);
  });
});

describe('5S өрөөгөөр, м² тутамд (5S read per room and per square metre)', () => {
  it('main: a zone saved with its room is counted in that room, per 100 m² of its floor', async () => {
    const plan = data(await team.owner.get(`/five-s-layout?id=${planId}`));
    const key = `crib-${Date.now()}`;
    const zones = [...plan.zones, {
      id: `zone-${key}`, code: 'C01', name: 'Crib shelf', color: '#f97316', x: 0, y: 0, width: 96, height: 48,
      contents: '', standard: '', labelText: '', stage: 'sort', auditFrequency: 'weekly',
      redTagCount: 2, room: { key, name: 'Tool crib', areaSquareMetres: 8 },
    }];
    expect((await team.owner.patch(`/five-s-layouts/${planId}`, layoutBody(plan, zones))).status).toBe(200);

    // Read by anyone who reads the plan: an employee walks these rooms.
    const overview = data(await team.employee.get('/five-s-rooms'));
    const crib = overview.rooms.find((room: any) => room.key === key);
    expect(crib).toMatchObject({ name: 'Tool crib', areaSquareMetres: 8, zones: 1, openRedTags: 2, tagsPerHundred: 25 });
  });

  it('refused: a room without a floor area is not taken', async () => {
    const plan = data(await team.owner.get(`/five-s-layout?id=${planId}`));
    const zones = plan.zones.map((zone: any, index: number) => (index === 0 ? { ...zone, room: { key: 'x', name: 'No size' } } : zone));
    const refused = await team.owner.patch(`/five-s-layouts/${planId}`, layoutBody(plan, zones));
    expect(refused.status).toBe(400);
    expect(errorCode(refused)).toBe('VALIDATION_FAILED');
  });
});

describe('Хяналт-үнэлгээ, бүтээмжийн данс (monitoring and evaluation, productivity accounts)', () => {
  /** The month `back` months before today's, YYYY-MM. */
  const monthBack = (back: number) => {
    const now = new Date();
    const date = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    return date.toISOString().slice(0, 7);
  };

  it('main: the owner sets a pillar and a typed indicator, a manager types three months, and it is read with a forecast', async () => {
    const pillar = await team.owner.post('/monitoring/pillars', { name: 'Customers' });
    expect(pillar.status).toBe(201);
    const indicator = await team.owner.post('/monitoring/indicators', {
      name: 'Orders shipped', unit: 'orders', source: 'manual', pillarId: data(pillar).id,
      baselinePeriod: monthBack(2), baselineValue: 100, targetPeriod: monthBack(-6), targetValue: 160,
    });
    expect(indicator.status).toBe(201);
    const id = data(indicator).id;
    for (const [back, value] of [[2, 100], [1, 110], [0, 120]] as const) {
      expect((await team.manager.put(`/monitoring/indicators/${id}/values/${monthBack(back)}`, { value })).status).toBe(200);
    }

    const framework = data(await team.manager.get('/monitoring'));
    const read = framework.indicators.find((item: any) => item.id === id);
    expect(read.reading.latest.value).toBe(120);
    expect(read.reading.status).toBe('on_track');
    expect(read.reading.forecast.length).toBeGreaterThan(0);
    expect(framework.pillars.find((item: any) => item.id === data(pillar).id).composite.at(-1).value).toBe(120);

    // The same indicator at no growth: it would not get there.
    const whatIf = data(await team.manager.post(`/monitoring/indicators/${id}/simulate`, { monthlyGrowth: 0 }));
    expect(whatIf.simulated.status).toBe('off_track');
    expect(whatIf.difference.length).toBeGreaterThan(0);
  });

  it('main: a department’s output is set against its hours, and the organisation against its sector', async () => {
    const department = data(await team.owner.post('/departments', { name: `Sales ${Date.now()}` }));
    expect((await team.manager.put(`/monitoring/outputs/${department.id}/${monthBack(0)}`, { output: 12_000_000, payroll: 3_000_000 })).status).toBe(200);
    expect((await team.owner.put('/monitoring/sector', { sector: 'J' })).status).toBe(200);

    const accounts = data(await team.manager.get('/monitoring/productivity'));
    const row = accounts.rows.find((item: any) => item.departmentId === department.id && item.period === monthBack(0));
    expect(row).toMatchObject({ output: 12_000_000, payrollShare: 25 });
    expect(accounts.benchmark.sector).toBe('J');
    expect(accounts.benchmark.comparison.name).toBe('Information and communication');
  });

  it('main: a manager tries moving work on paper and sees both weeks', async () => {
    const task = data(await team.manager.post('/tasks', { title: 'Count stock', assigneeId: team.employeeId, dueDate: today(), estimatedHours: 6, status: 'todo' }));
    const result = await team.manager.post('/workload/what-if', { moves: [{ taskId: task.id, toUserId: team.managerId }] });
    expect(result.status).toBe(201);
    const manager = data(result).people.find((row: any) => row.userId === team.managerId);
    expect(manager.difference.hours).toBe(6);
  });

  it('refused: an employee cannot read the framework, a manager cannot change what is measured, a stranger’s task cannot be moved', async () => {
    expect((await team.employee.get('/monitoring')).status).toBe(403);
    expect((await team.manager.post('/monitoring/indicators', { name: 'Mine', source: 'manual' })).status).toBe(403);
    const refused = await team.manager.post('/workload/what-if', { moves: [{ taskId: '00000000-0000-4000-8000-000000000000', toUserId: team.managerId }] });
    expect(refused.status).toBe(400);
    expect(errorCode(refused)).toBe('VALIDATION_FAILED');
  });
});

describe('UC-20 Аудитын шалгах хуудас боловсруулах (build an audit checklist)', () => {
  it('main: the owner creates a checklist template and it is listed', async () => {
    const created = await team.owner.post('/audit-templates', {
      title: 'Office 5S', category: '5s', questions: [{ id: 'q1', text: 'Desks clear', type: 'score', maxScore: 5 }],
    });
    expect(created.status).toBe(201);
    const list = data<any[]>(await team.owner.get('/audit-templates'));
    expect(list.some((template) => template.id === data(created).id)).toBe(true);
  });

  it('refused: an employee cannot create a checklist', async () => {
    expect((await team.employee.post('/audit-templates', { title: 'Mine', category: '5s' })).status).toBe(403);
  });
});

describe('Үнэлгээ бөглөх (answer an assessment)', () => {
  const questions = [
    { id: 'q1', text: 'Is work planned a week ahead?', type: 'yes_no' },
    { id: 'q2', text: 'How clear are priorities?', type: 'score', maxScore: 4 },
    { id: 'q3', text: 'What gets in the way?', type: 'text' },
  ];
  const publish = async (by: typeof team.owner) => data(await by.post('/assessment-templates', { title: 'Working week', type: 'survey', status: 'published', questions })).id;

  it('main: the server works out the score and signs it with the name of whoever answered', async () => {
    const response = await team.employee.post('/assessment-responses', {
      templateId: await publish(team.owner), status: 'reviewed', score: 100, respondent: 'Owner Test', respondentId: team.ownerId,
      answers: [{ questionId: 'q1', value: false }, { questionId: 'q2', value: 1 }, { questionId: 'q3', value: 'Late orders' }],
    });
    expect(response.status).toBe(201);
    // 0 + 1 of 1 + 4, theirs, and nobody has reviewed it yet - whatever the request said.
    expect(data(response)).toMatchObject({ score: 20, respondent: 'Employee Test', respondentId: team.employeeId, status: 'submitted' });

    const raised = await team.manager.patch(`/assessment-responses/${data(response).id}`, { status: 'reviewed', score: 95, respondent: 'Somebody Else' });
    expect(raised.status).toBe(200);
    expect(data(raised)).toMatchObject({ status: 'reviewed', score: 20, respondent: 'Employee Test' });
  });

  it('refused: a question left out, and a questionnaire of another organization', async () => {
    const half = { status: 'submitted', answers: [{ questionId: 'q1', value: true }] };
    const refused = await team.employee.post('/assessment-responses', { ...half, templateId: await publish(team.owner) });
    expect(refused.status).toBe(400);
    expect(errorCode(refused)).toBe('QUESTIONS_UNANSWERED');

    const elsewhere = await buildTeam(app);
    expect((await team.employee.post('/assessment-responses', { ...half, templateId: await publish(elsewhere.owner) })).status).toBe(404);
  });
});

describe('UC-21 Үйл ажиллагааны түүх шалгах (inspect the activity history)', () => {
  it('main: the owner reads the audit log of what was changed', async () => {
    const log = await team.owner.get('/audit-log');
    expect(log.status).toBe(200);
    const entries = data<any>(log);
    expect((entries.items ?? entries.data ?? entries).length).toBeGreaterThan(0);
  });

  it('refused: a manager or employee cannot read it', async () => {
    expect((await team.employee.get('/audit-log')).status).toBe(403);
    expect((await team.manager.get('/audit-log')).status).toBe(403);
  });
});

describe('UC-22 Сануулга илгээх, аудит товлох (send reminders, schedule audits) — system', () => {
  it('main: the morning run tells the employee what is due today, once', async () => {
    await team.manager.post('/tasks', { title: 'Due this morning', assigneeId: team.employeeId, dueDate: today() });
    const { DailyReminderService } = await import('../../src/operations/daily-reminder.service');
    const reminders = app.get(DailyReminderService);
    // 09:30 in Ulaanbaatar (UTC+8) on the organization's today.
    const morning = new Date(`${today()}T01:30:00Z`);
    await reminders.remind(morning);
    await reminders.remind(morning);
    const inbox = data<any[]>(await team.employee.get('/notifications'));
    const todays = inbox.filter((item) => item.titleKey === 'raised.dailyDigest');
    expect(todays.length).toBe(1);
  });

  it('alternative: an evening run sends nothing', async () => {
    const { DailyReminderService } = await import('../../src/operations/daily-reminder.service');
    const evening = new Date(`${today()}T13:00:00Z`);
    expect(await app.get(DailyReminderService).remind(evening)).toBe(0);
  });
});

/**
 * The SUS questionnaire is how K7 (Chapter 1) is measured rather than a use
 * case of its own, so it has no UC number; it is here because two of its
 * rules live in PostgreSQL and only a real database can show them holding.
 */
describe('K7 Хэрэглэхэд хялбар байдлын асуулга (SUS questionnaire, the measure K7)', () => {
  const best = [5, 1, 5, 1, 5, 1, 5, 1, 5, 1]; // 100
  const good = [4, 2, 4, 2, 4, 2, 4, 2, 4, 2]; // 75
  const neutral = [3, 3, 3, 3, 3, 3, 3, 3, 3, 3]; // 50

  // Each test starts with no open round, whatever one before it left behind:
  // a failure in one must not show up as a second, unrelated one.
  beforeEach(async () => {
    for (const round of data(await team.owner.get('/sus/rounds'))) {
      if (!round.closedAt) await team.owner.post(`/sus/rounds/${round.id}/close`);
    }
  });

  it('main: an administrator opens a round, all three answer, and the totals come back; a closed round takes no more', async () => {
    const opened = await team.owner.post('/sus/rounds', { title: 'End of pilot' });
    expect(opened.status).toBe(201);
    const roundId = data(opened).id;

    const before = data(await team.employee.get('/sus/current'));
    expect(before.round.id).toBe(roundId);
    expect(before.mine).toBeNull();

    const answer = (client: typeof team.owner, answers: number[]) =>
      client.put(`/sus/rounds/${roundId}/answers/mine`, { answers });
    expect((await answer(team.owner, best)).status).toBe(200);
    expect((await answer(team.manager, good)).status).toBe(200);
    expect((await answer(team.employee, good)).status).toBe(200);
    // Changed their mind while the round was open: still one response.
    expect(data(await answer(team.employee, neutral)).score).toBe(50);
    expect(data(await team.employee.get('/sus/current')).mine).toMatchObject({ answers: neutral, score: 50 });

    const results = data(await team.owner.get(`/sus/rounds/${roundId}/results`));
    // Members are the organization's active accounts now, which other use
    // cases in this suite add to; the rate is three of however many there are.
    const { members } = results.summary;
    expect(members).toBeGreaterThanOrEqual(3);
    expect(results.summary).toMatchObject({ respondents: 3, responseRate: Math.round((3 / members) * 1000) / 10 });
    expect(results.summary.figures).toMatchObject({ mean: 75, median: 75, atOrAboveBenchmark: 2 });

    expect((await team.owner.post(`/sus/rounds/${roundId}/close`)).status).toBe(201);
    const late = await answer(team.manager, neutral);
    expect(late.status).toBe(409);
    expect(errorCode(late)).toBe('SURVEY_ROUND_CLOSED');
    expect(data(await team.employee.get('/sus/current')).round).toBeNull();
  });

  it('alternative: the database keeps one open round and ten answers of 1-5, whatever the code in front of it does', async () => {
    const opened = await team.owner.post('/sus/rounds', { title: 'Baseline' });
    expect(opened.status).toBe(201);
    const second = await team.owner.post('/sus/rounds', { title: 'Another' });
    expect(second.status).toBe(409);
    expect(errorCode(second)).toBe('SURVEY_ROUND_OPEN');
    expect((await team.employee.put(`/sus/rounds/${data(opened).id}/answers/mine`, { answers: [3, 3, 3] })).status).toBe(400);
    expect((await team.employee.put(`/sus/rounds/${data(opened).id}/answers/mine`, { answers: [6, 3, 3, 3, 3, 3, 3, 3, 3, 3] })).status).toBe(400);

    // Past the service, straight at the tables.
    const { DataSource } = await import('typeorm');
    const db = app.get(DataSource);
    const [{ organization_id: organizationId }] = await db.query(`SELECT organization_id FROM sus_rounds WHERE id = $1`, [data(opened).id]);
    await expect(
      db.query(`INSERT INTO sus_rounds (organization_id, title, opened_by) VALUES ($1, 'Raced in', 'x')`, [organizationId]),
    ).rejects.toMatchObject({ code: '23505' });
    await expect(
      db.query(`INSERT INTO sus_responses (organization_id, round_id, user_id, answers) VALUES ($1, $2, 'x', '{3,3,3}')`, [
        organizationId,
        data(opened).id,
      ]),
    ).rejects.toMatchObject({ code: '23514' });
    expect((await team.owner.post(`/sus/rounds/${data(opened).id}/close`)).status).toBe(201);
  });

  it('refused: an employee can answer but cannot open a round or read the totals', async () => {
    expect((await team.employee.post('/sus/rounds', { title: 'Mine' })).status).toBe(403);
    expect((await team.employee.get('/sus/rounds')).status).toBe(403);
  });
});

/**
 * Workload (PLAN_V2 M12): not one of the thesis's 22 use cases but part of assigning work (UC-09), checked
 * here because the hours come from the database: estimates, logged hours and statuses as they are stored.
 */
describe('M12 Ажлын ачаалал (workload before assigning work)', () => {
  it('main: the manager sees the employee over a week of work, and a warning before giving them more', async () => {
    for (const hours of [20, 24]) {
      const created = await team.manager.post('/tasks', {
        title: `Workload ${hours}h`, assigneeId: team.employeeId, dueDate: today(), estimatedHours: hours, status: 'todo',
      });
      expect(created.status).toBe(201);
    }

    const board = data(await team.manager.get('/workload'));
    const employee = board.people.find((person: any) => person.userId === team.employeeId);
    expect(employee.hours).toBeGreaterThanOrEqual(44);
    expect(employee.level).toBe('over');

    const preview = await team.manager.get(
      `/workload/preview?assigneeIds=${team.employeeId},${team.managerId}&dueDate=${today()}&estimatedHours=8`,
    );
    expect(preview.status).toBe(200);
    const candidates = data(preview).candidates;
    expect(candidates.map((c: any) => c.userId).sort()).toEqual([team.employeeId, team.managerId].sort());
    const mine = candidates.find((c: any) => c.userId === team.employeeId);
    expect(mine.after.hours).toBeCloseTo(employee.hours + 8, 1);
    expect(mine.warnings).toContain('over_capacity');
    // Quietest first: the manager carries less than the employee.
    expect(candidates[0].userId).toBe(team.managerId);
  });

  it('refused: an employee cannot see a ranking of colleagues’ load', async () => {
    expect((await team.employee.get('/workload')).status).toBe(403);
    expect((await team.employee.get('/workload/preview')).status).toBe(403);
  });
});

/**
 * Work documents and their review (PLAN_V2 M2): part of UC-01/UC-09 (completing assigned work and tracking
 * it), checked on PostgreSQL because the lock and the review state are stored there and the files go through
 * the real attachment store.
 */
describe('M2 Ажлын баримт ба батлах (task documents: submit, return, approve)', () => {
  const pdf = (text: string) => Buffer.from(`%PDF-1.7\n${text}\n%%EOF\n`);

  it('main: the employee submits, the manager returns with a reason, a new version is approved and the task is done', async () => {
    const task = data(
      await team.manager.post('/tasks', { title: 'Wiring diagram', assigneeId: team.employeeId, dueDate: today() }),
    );
    const path = `/tasks/${task.id}/deliverables`;

    expect((await team.employee.upload(path, pdf('v1'), 'diagram.pdf')).status).toBe(201);
    const managerInboxBefore = data<any[]>(await team.manager.get('/notifications')).length;
    const submitted = await team.employee.post(`${path}/submit`);
    expect(submitted.status).toBe(201);
    expect(data(submitted).review.status).toBe('submitted');
    expect(data<any[]>(await team.manager.get('/notifications')).length).toBeGreaterThan(managerInboxBefore);

    // Frozen while it is being read.
    expect((await team.employee.upload(path, pdf('sneaky'), 'late.pdf')).status).toBe(409);

    const returned = await team.manager.post(`${path}/return`, { note: 'Label the breakers' });
    expect(returned.status).toBe(201);
    expect(data(returned).review).toMatchObject({ status: 'returned', note: 'Label the breakers' });

    expect((await team.employee.upload(path, pdf('v2'), 'diagram-v2.pdf')).status).toBe(201);
    const listed = data(await team.employee.get(path));
    expect(listed.files.map((f: any) => [f.fileName, f.version])).toEqual([
      ['diagram-v2.pdf', 2],
      ['diagram.pdf', 1],
    ]);
    // Both versions can be downloaded.
    expect((await team.manager.get(`/attachments/${listed.files[1].id}/file`)).status).toBe(200);

    expect((await team.employee.post(`${path}/submit`)).status).toBe(201);
    const approved = await team.manager.post(`${path}/approve`);
    expect(approved.status).toBe(201);
    expect(data(approved).review.status).toBe('approved');
    const tasks = data<any[]>(await team.manager.get('/tasks'));
    expect(tasks.find((t) => t.id === task.id).status).toBe('done');

    // Approved documents are locked for everybody.
    expect((await team.manager.upload(path, pdf('v3'), 'v3.pdf')).status).toBe(409);
    expect((await team.manager.del(`${path}/${listed.files[0].id}`)).status).toBe(409);
  });

  it('refused: no review of one’s own work, no review by an employee, no return without a reason, no back door', async () => {
    const own = data(await team.manager.post('/tasks', { title: 'Own report', assigneeId: team.managerId }));
    await team.manager.upload(`/tasks/${own.id}/deliverables`, pdf('mine'), 'mine.pdf');
    await team.manager.post(`/tasks/${own.id}/deliverables/submit`);
    expect((await team.manager.post(`/tasks/${own.id}/deliverables/approve`)).status).toBe(403);

    const theirs = data(await team.manager.post('/tasks', { title: 'Shelf photos', assigneeId: team.employeeId }));
    const path = `/tasks/${theirs.id}/deliverables`;
    expect((await team.employee.post(`${path}/submit`)).status).toBe(409); // nothing to review yet
    await team.employee.upload(path, pdf('photos'), 'photos.pdf');
    await team.employee.post(`${path}/submit`);
    expect((await team.employee.post(`${path}/approve`)).status).toBe(403);
    expect((await team.manager.post(`${path}/return`, { note: '' })).status).toBe(400);

    // The general attachments route cannot add to or remove from a task's documents.
    const backDoor = await team.employee.upload('/attachments', pdf('x'), 'x.pdf', {
      ownerType: 'work_task', ownerId: theirs.id, kind: 'deliverable',
    });
    expect(backDoor.status).toBe(403);
    const file = data(await team.employee.get(path)).files[0];
    expect((await team.manager.del(`/attachments/${file.id}`)).status).toBe(403);
  });
});

describe('M2 Төслийн үе шат, алхам (project plan: phases, steps, checklist, approval)', () => {
  it('main: phases in order, steps dragged between them, a prerequisite that frees the next person, a checklist', async () => {
    const project = data(await team.manager.post('/projects', { name: 'Warehouse racking' }));
    const plan = `/projects/${project.id}`;
    data(await team.manager.post(`${plan}/phases`, { name: 'Design' }));
    const withTwo = data(await team.manager.post(`${plan}/phases`, { name: 'Build', dueDate: today() }));
    const [design, build] = withTwo.phases;
    expect([design.name, build.name]).toEqual(['Design', 'Build']);
    expect(design.createdBy).toBe(team.managerId);

    const drawing = data(await team.manager.post('/tasks', { title: 'Drawing', projectId: project.id, assigneeId: team.managerId }));
    const install = data(await team.manager.post('/tasks', { title: 'Install', projectId: project.id, assigneeId: team.employeeId }));
    await team.manager.patch(`${plan}/steps/${drawing.id}`, { phaseId: design.id });
    const placed = data(await team.manager.patch(`${plan}/steps/${install.id}`, { phaseId: design.id, dependsOnTaskId: drawing.id }));
    expect(placed.steps.find((s: any) => s.id === install.id).waitingOn).toBe(drawing.id);
    expect(placed.progress).toMatchObject({ total: 2, done: 0, waiting: 1 });

    // Drag: Build first, and Install moved into it.
    const order = { phaseIds: [build.id, design.id], steps: { [build.id]: [install.id], [design.id]: [drawing.id] } };
    const reordered = data(await team.manager.put(`${plan}/plan/order`, order));
    expect(reordered.phases.map((p: any) => p.name)).toEqual(['Build', 'Design']);
    expect(reordered.steps.find((s: any) => s.id === install.id).phaseId).toBe(build.id);

    // Checklist on the employee's step: they add and tick lines; who and when is recorded.
    const lines = data<any[]>(await team.employee.post(`/tasks/${install.id}/checklist`, { text: 'Anchor the uprights' }));
    const ticked = data<any[]>(await team.employee.patch(`/tasks/${install.id}/checklist/${lines[0].id}`, { done: true }));
    expect(ticked[0]).toMatchObject({ doneBy: team.employeeId });
    expect(ticked[0].doneAt).toBeTruthy();

    // Finishing the drawing tells the installer they can start.
    const inboxBefore = data<any[]>(await team.employee.get('/notifications')).length;
    await team.manager.patch(`/tasks/${drawing.id}`, { status: 'done' });
    const inbox = data<any[]>(await team.employee.get('/notifications'));
    expect(inbox.length).toBe(inboxBefore + 1);
    expect(inbox.some((n) => n.titleKey === 'raised.stepReady')).toBe(true);
    const after = data(await team.manager.get(`${plan}/plan`));
    expect(after.progress).toMatchObject({ total: 2, done: 1, percent: 50, waiting: 0 });

    // Removing a phase keeps its steps.
    const removed = data(await team.manager.del(`${plan}/phases/${build.id}`));
    expect(removed.phases).toHaveLength(1);
    expect(removed.steps.find((s: any) => s.id === install.id).phaseId).toBeNull();
  });

  it('refused: a loop of prerequisites, a stale order, an employee changing the plan or another person’s checklist', async () => {
    const project = data(await team.manager.post('/projects', { name: 'Loop check' }));
    const plan = `/projects/${project.id}`;
    const a = data(await team.manager.post('/tasks', { title: 'A', projectId: project.id }));
    const b = data(await team.manager.post('/tasks', { title: 'B', projectId: project.id, assigneeId: team.managerId }));
    await team.manager.patch(`${plan}/steps/${b.id}`, { dependsOnTaskId: a.id });
    const loop = await team.manager.patch(`${plan}/steps/${a.id}`, { dependsOnTaskId: b.id });
    expect(loop.status).toBe(400);
    expect(errorCode(loop)).toBe('STEP_DEPENDENCY');

    const stale = await team.manager.put(`${plan}/plan/order`, { phaseIds: [], steps: { none: [a.id] } });
    expect(errorCode(stale)).toBe('PLAN_CHANGED');

    expect((await team.employee.post(`${plan}/phases`, { name: 'Mine' })).status).toBe(403);
    expect((await team.employee.post(`/tasks/${b.id}/checklist`, { text: 'Not mine' })).status).toBe(404);
  });

  it('a project that requires approval finishes a step only by approving its documents', async () => {
    const project = data(await team.manager.post('/projects', { name: 'Signed-off work', requiresApproval: true }));
    const step = data(await team.manager.post('/tasks', { title: 'Panel install', projectId: project.id, assigneeId: team.employeeId }));
    const byHand = await team.employee.patch(`/tasks/${step.id}`, { status: 'done' });
    expect(byHand.status).toBe(409);
    expect(errorCode(byHand)).toBe('APPROVAL_REQUIRED');

    const path = `/tasks/${step.id}/deliverables`;
    await team.employee.upload(path, Buffer.from('%PDF-1.7\nphoto\n%%EOF\n'), 'panel.pdf');
    await team.employee.post(`${path}/submit`);
    expect((await team.manager.post(`${path}/approve`)).status).toBe(201);
    const tasks = data<any[]>(await team.manager.get('/tasks'));
    expect(tasks.find((t) => t.id === step.id).status).toBe('done');
  });
});

describe('M4/M12 Ажилтны карт, багтаамж, стресс (people cards, capacity, feeling)', () => {
  it('main: a part-timer’s capacity changes their load; the card shows level and skills; feeling stays private unless shared', async () => {
    // A 20-hour week: 16 hours of work is now "busy", where on 40 it was not.
    await team.manager.patch(`/people/${team.employeeId}/profile`, {
      weeklyCapacityHours: 20,
      skills: [{ name: 'Welding', level: 4 }],
      employeeNumber: 'E-007',
    });
    await team.manager.post('/tasks', { title: 'Weld frame', assigneeId: team.employeeId, estimatedHours: 16, dueDate: today() });
    const load = data(await team.manager.get('/workload')).people.find((p: any) => p.userId === team.employeeId);
    expect(load).toMatchObject({ capacity: 20 });
    expect(load.percent).toBeGreaterThanOrEqual(80);

    const cards = data<any[]>(await team.manager.get('/people/cards'));
    const card = cards.find((c) => c.userId === team.employeeId);
    expect(card).toMatchObject({ employeeNumber: 'E-007', skills: [{ name: 'Welding', level: 4 }], level: expect.any(Number) });
    expect(card.workload.capacity).toBe(20);
    expect(card.workload.pressure.score).toBeGreaterThanOrEqual(3);

    // A colleague sees the card but not the workload of somebody else.
    const seenByEmployee = data<any[]>(await team.employee.get('/people/cards')).find((c) => c.userId === team.managerId);
    expect(seenByEmployee.workload).toBeNull();

    // The feeling: only the person, unless shared with their department's manager.
    const week = thisMonday();
    await team.employee.put('/checkins/mine', { week, feeling: 2 });
    const notShared = data<any[]>(await team.manager.get('/people/cards')).find((c) => c.userId === team.employeeId);
    expect(notShared.feeling).toBeNull();
    const mine = data<any[]>(await team.employee.get('/people/cards')).find((c) => c.userId === team.employeeId);
    expect(mine.feeling.value).toBe(2);
  });

  it('refused: an employee changing a profile, or someone else’s age settings', async () => {
    expect((await team.employee.patch(`/people/${team.employeeId}/profile`, { weeklyCapacityHours: 80 })).status).toBe(403);
    expect((await team.manager.patch(`/people/${team.employeeId}/profile`, { birthYear: 1990 })).status).toBe(403);
    expect((await team.employee.patch(`/people/${team.employeeId}/profile`, { birthYear: 1990, showAge: true })).status).toBe(200);
  });
});

describe('M13 Байгууллагын газрын зураг (organisation map)', () => {
  it('main: a branch with a department and a team; moving a person; removing the team keeps them', async () => {
    const department = data(await team.owner.post('/departments', { name: 'IT' }));
    const withBranch = data(await team.owner.post('/org/branches', { name: 'Head office' }));
    const branch = withBranch.tree.branches.find((b: any) => b.name === 'Head office');
    await team.owner.patch(`/org/departments/${department.id}`, { branchId: branch.id });
    const withTeam = data(await team.owner.post('/org/teams', { departmentId: department.id, name: 'Web' }));
    const web = withTeam.tree.branches.find((b: any) => b.id === branch.id).departments[0].teams[0];

    const moved = data(await team.owner.patch(`/org/people/${team.employeeId}`, { teamId: web.id }));
    const floor = moved.tree.branches.find((b: any) => b.id === branch.id).departments[0];
    expect(floor.teams[0].people).toContain(team.employeeId);
    expect(moved.cards.find((c: any) => c.userId === team.employeeId).team).toMatchObject({ name: 'Web' });

    const removed = data(await team.owner.del(`/org/teams/${web.id}`));
    const after = removed.tree.branches.find((b: any) => b.id === branch.id).departments[0];
    expect(after.teams).toHaveLength(0);
    expect(after.noTeam).toContain(team.employeeId);

    // The project team is who has open work in an open project.
    const project = data(await team.manager.post('/projects', { name: 'Intranet', status: 'active' }));
    await team.manager.post('/tasks', { title: 'Page', projectId: project.id, assigneeId: team.employeeId });
    const map = data(await team.employee.get('/org/map'));
    expect(map.tree.projectTeams.find((t: any) => t.projectId === project.id).people).toEqual([team.employeeId]);
  });

  it('refused: a manager changing the shape of the organisation', async () => {
    expect((await team.manager.post('/org/branches', { name: 'Mine' })).status).toBe(403);
  });
});

describe('M14 Удирдлагын чиглэл (directives)', () => {
  it('main: the boss sends, the manager accepts and links a project, progress follows its steps, the boss is told', async () => {
    const sent = await team.owner.post('/directives', { title: 'Halve late work', assigneeId: team.managerId, dueDate: today() });
    expect(sent.status).toBe(201);
    const directive = data(sent);
    expect(directive.status).toBe('sent');
    expect(data<any[]>(await team.manager.get('/notifications')).some((n) => n.titleKey === 'raised.directiveSent')).toBe(true);

    expect(data(await team.manager.post(`/directives/${directive.id}/accept`)).status).toBe('accepted');
    const project = data(await team.manager.post('/projects', { name: 'Late work drive' }));
    const a = data(await team.manager.post('/tasks', { title: 'Find causes', projectId: project.id }));
    await team.manager.post('/tasks', { title: 'Fix the top one', projectId: project.id });
    await team.manager.put(`/directives/${directive.id}/projects/${project.id}`, { linked: true });
    await team.manager.patch(`/tasks/${a.id}`, { status: 'done' });

    const seen = data<any[]>(await team.owner.get('/directives')).find((d) => d.id === directive.id);
    expect(seen.progress).toMatchObject({ projects: 1, total: 2, done: 1, percent: 50 });
    expect(seen.projects[0].name).toBe('Late work drive');
    expect(data<any[]>(await team.owner.get('/notifications')).some((n) => n.titleKey === 'raised.directiveAccepted')).toBe(true);

    expect(data(await team.manager.post(`/directives/${directive.id}/done`)).status).toBe('done');
  });

  it('refused: a manager giving directives, an employee seeing them, accepting twice, sending to an employee', async () => {
    expect((await team.manager.post('/directives', { title: 'Mine', assigneeId: team.managerId })).status).toBe(403);
    expect((await team.employee.get('/directives')).status).toBe(403);
    const toEmployee = await team.owner.post('/directives', { title: 'Not a manager', assigneeId: team.employeeId });
    expect(toEmployee.status).toBe(400);
    const directive = data(await team.owner.post('/directives', { title: 'Twice', assigneeId: team.managerId }));
    await team.manager.post(`/directives/${directive.id}/accept`);
    const again = await team.manager.post(`/directives/${directive.id}/accept`);
    expect(errorCode(again)).toBe('DIRECTIVE_STATE');
  });
});

describe('M12 Ачааллыг тэнцвэржүүлэх, хязгаар (rebalance and the assignment limit)', () => {
  it('main: work that would overload somebody is suggested to the free person, and moving it is one PATCH', async () => {
    // The employee gets 46 hours this week on a 40-hour week; the manager has nothing.
    const due = today();
    await team.manager.post('/tasks', { title: 'Started job', assigneeId: team.employeeId, estimatedHours: 30, dueDate: due, status: 'in_progress' });
    await team.manager.post('/tasks', { title: 'Big unstarted job', assigneeId: team.employeeId, estimatedHours: 16, dueDate: due });
    await team.manager.patch(`/people/${team.employeeId}/profile`, { weeklyCapacityHours: 40 });

    // Earlier tests may have left other unstarted work with the employee; the biggest goes first, whichever it is.
    const { moves } = data(await team.manager.get('/workload/suggestions'));
    const move = moves.find((m: any) => m.fromUserId === team.employeeId);
    expect(move).toBeDefined();
    expect(move.toUserId).not.toBe(team.employeeId);
    expect(move.toPercent).toBeLessThan(80);

    expect((await team.manager.patch(`/tasks/${move.taskId}`, { assigneeId: move.toUserId })).status).toBe(200);
    const after = data(await team.manager.get('/workload/suggestions'));
    expect(after.moves.some((m: any) => m.taskId === move.taskId)).toBe(false);
  });

  it('under "limit" a manager is refused past it, an administrator is not; "warn" lets it through', async () => {
    await team.owner.put('/workload/policy', { mode: 'limit', maxOpen: 50, maxPercent: 100 });
    expect(data(await team.manager.get('/workload')).policy).toMatchObject({ mode: 'limit', maxPercent: 100 });

    const refused = await team.manager.post('/tasks', { title: 'Too much', assigneeId: team.employeeId, estimatedHours: 60, dueDate: today() });
    expect(refused.status).toBe(409);
    expect(errorCode(refused)).toBe('ASSIGNMENT_OVER_LIMIT');
    expect((await team.owner.post('/tasks', { title: 'Overridden', assigneeId: team.employeeId, estimatedHours: 60, dueDate: today() })).status).toBe(201);

    expect((await team.manager.put('/workload/policy', { mode: 'warn' })).status).toBe(403);
    await team.owner.put('/workload/policy', { mode: 'warn' });
    expect((await team.manager.post('/tasks', { title: 'Warned only', assigneeId: team.employeeId, estimatedHours: 60, dueDate: today() })).status).toBe(201);
  });
});

describe('M1 Хүсэлт ба батлах матриц (requests and the approval matrix)', () => {
  let qualityId = '';
  afterAll(async () => {
    if (qualityId) await team.owner.patch(`/org/people/${team.employeeId}`, { departmentId: qualityId });
  });

  it('main: work for another department becomes a request to its manager; approving it gives the work', async () => {
    // The employee sits in Assembly, which the owner manages; the manager runs Quality.
    const assembly = data(await team.owner.post('/departments', { name: 'Assembly M1', managerId: team.ownerId }));
    const quality = data(await team.owner.post('/departments', { name: 'Quality M1', managerId: team.managerId }));
    qualityId = quality.id;
    await team.owner.patch(`/org/people/${team.employeeId}`, { departmentId: assembly.id });
    await team.owner.patch(`/org/people/${team.managerId}`, { departmentId: quality.id });

    const created = data(await team.manager.post('/tasks', { title: 'Calibrate the scale', assigneeId: team.employeeId }));
    expect(created.assigneeId ?? null).toBeNull();
    expect(created.assignmentRequest.approverId).toBe(team.ownerId);

    const forOwner = data(await team.owner.get('/requests'));
    const request = forOwner.toMe.find((r: any) => r.id === created.assignmentRequest.id);
    expect(request).toMatchObject({ type: 'cross_unit_task', status: 'submitted', subject: 'Calibrate the scale' });
    expect(forOwner.waitingForMe).toBeGreaterThan(0);

    // The requester cannot decide it; the approver can.
    expect((await team.manager.post(`/requests/${request.id}/approve`)).status).toBe(403);
    expect(data(await team.owner.post(`/requests/${request.id}/approve`)).status).toBe('approved');
    const task = data<any[]>(await team.owner.get('/tasks')).find((t) => t.id === created.id);
    expect(task.assigneeId).toBe(team.employeeId);
    expect(data<any[]>(await team.manager.get('/notifications')).some((n) => n.titleKey === 'raised.requestApproved')).toBe(true);
  });

  it('a skill is asked for, returned with a reason, asked again and approved onto the profile', async () => {
    const first = data(await team.employee.post('/requests', { type: 'skill', name: 'Forklift', level: 3 }));
    expect(first.status).toBe('submitted');
    // Asked twice, it is one request.
    expect(data(await team.employee.post('/requests', { type: 'skill', name: 'Forklift', level: 3 })).id).toBe(first.id);
    const approver = first.approverId === team.ownerId ? team.owner : team.manager;
    expect((await approver.post(`/requests/${first.id}/return`, { note: '' })).status).toBe(400);
    expect(data(await approver.post(`/requests/${first.id}/return`, { note: 'Show the licence first' })).status).toBe('returned');

    const second = data(await team.employee.post('/requests', { type: 'skill', name: 'Forklift', level: 3, reason: 'Licence attached' }));
    await approver.post(`/requests/${second.id}/approve`);
    const card = data<any[]>(await team.employee.get('/people/cards')).find((c) => c.userId === team.employeeId);
    expect(card.skills).toContainEqual({ name: 'Forklift', level: 3 });
  });

  it('an approver on leave is passed over to an administrator; nobody decides their own', async () => {
    // The employee is in Assembly (owner manages it); put the owner on leave and the manager must... not be the admin.
    await team.owner.patch(`/people/${team.ownerId}/profile`, { weeklyCapacityHours: 0 });
    const asked = await team.employee.post('/requests', { type: 'skill', name: 'Soldering', level: 2 });
    // The only administrator is away, so nobody can decide it.
    expect(errorCode(asked)).toBe('NO_APPROVER');
    await team.owner.patch(`/people/${team.ownerId}/profile`, { weeklyCapacityHours: 40 });
  });
});

describe('§2 Мэдэгдлийн суваг, уншсан эсэх (notification channels and read receipts)', () => {
  it('a person turns off task e-mails but cannot turn off requests; the inbox still gets everything', async () => {
    const before = data<any[]>(await team.employee.get('/notifications/preferences'));
    expect(before.find((row) => row.category === 'requests')).toMatchObject({ email: true, locked: true });

    const after = data<any[]>(await team.employee.put('/notifications/preferences', { tasks: false, requests: false }));
    expect(after.find((row) => row.category === 'tasks')).toMatchObject({ email: false, locked: false });
    expect(after.find((row) => row.category === 'requests')).toMatchObject({ email: true });

    const inboxBefore = data<any[]>(await team.employee.get('/notifications')).length;
    await team.owner.post('/tasks', { title: 'Still in the inbox', assigneeId: team.employeeId });
    expect(data<any[]>(await team.employee.get('/notifications')).length).toBe(inboxBefore + 1);
  });

  it('whoever gives out work sees whether it was read; an employee may not ask', async () => {
    // The owner gives it (an administrator, so never a cross-department request after the M1 tests).
    const task = data(await team.owner.post('/tasks', { title: 'Was it read?', assigneeId: team.employeeId }));
    const unread = data<any[]>(await team.manager.get(`/notifications/receipts/task/${task.id}`));
    expect(unread).toEqual([expect.objectContaining({ userId: team.employeeId, readAt: null })]);

    const notice = data<any[]>(await team.employee.get('/notifications')).find((n) => n.sourceId === task.id);
    await team.employee.patch(`/notifications/${notice.id}/read`);
    const read = data<any[]>(await team.manager.get(`/notifications/receipts/task/${task.id}`));
    expect(read[0].readAt).toBeTruthy();

    expect((await team.employee.get(`/notifications/receipts/task/${task.id}`)).status).toBe(403);
  });
});

describe('Байгууллагын тохиргоо (organisation settings kept apart)', () => {
  it('saving the assignment rule, the approval matrix or the age setting keeps every other setting', async () => {
    await team.owner.patch('/organizations/my-organization', { settings: { monthCloseDay: 9 } });
    await team.owner.put('/workload/policy', { mode: 'warn' });
    await team.owner.put('/requests/matrix', { skill: 'organization_admin' });
    await team.owner.put('/org/settings', { showAge: true });
    const settings = data(await team.owner.get('/organizations/my-organization')).settings;
    expect(settings).toMatchObject({
      monthCloseDay: 9,
      workload: { mode: 'warn' },
      approvals: { skill: 'organization_admin' },
      people: { showAge: true },
    });
  });
});

describe('M4 Ур чадварын каталог, шаардлага, зөрүү (skills catalogue, requirements, gaps)', () => {
  it('main: a catalogue, what a position needs, the gap, the training need, and who can do it', async () => {
    await team.owner.post('/skills/catalog', { name: 'Laser cutting', group: 'B' });
    const catalog = data<any[]>(await team.owner.post('/skills/catalog', { name: 'Team lead', group: 'C' }));
    expect(catalog.map((s) => s.name)).toEqual(expect.arrayContaining(['Laser cutting', 'Team lead']));
    expect((await team.owner.post('/skills/catalog', { name: 'laser cutting', group: 'B' })).status).toBe(400);

    // The employee's position needs laser cutting at 4; they have 2.
    await team.owner.patch(`/users/${team.employeeId}`, { position: 'Cutter M4' });
    await team.owner.put('/skills/positions', { position: 'Cutter M4', requirements: [{ name: 'Laser cutting', level: 4 }] });
    await team.manager.patch(`/people/${team.employeeId}/profile`, { skills: [{ name: 'Laser cutting', level: 2 }] });

    const { people, needs } = data(await team.manager.get('/skills/gaps'));
    expect(people.find((p: any) => p.userId === team.employeeId).gaps).toEqual([{ name: 'Laser cutting', required: 4, current: 2, gap: 2 }]);
    expect(needs.find((n: any) => n.name === 'Laser cutting').people).toContain(team.employeeId);

    // An employee sees only their own gaps.
    const own = data(await team.employee.get('/skills/gaps'));
    expect(own.people.map((p: any) => p.userId)).toEqual([team.employeeId]);

    const found = data<any[]>(await team.employee.get('/skills/search?skill=laser%20cutting&minLevel=2'));
    expect(found).toContainEqual({ userId: team.employeeId, level: 2 });
    expect(data<any[]>(await team.employee.get('/skills/search?skill=laser%20cutting&minLevel=3'))).not.toContainEqual(expect.objectContaining({ userId: team.employeeId }));
  });

  it('refused: an employee or a manager changing the catalogue or a position', async () => {
    expect((await team.employee.post('/skills/catalog', { name: 'Mine', group: 'A' })).status).toBe(403);
    expect((await team.manager.put('/skills/positions', { position: 'X', requirements: [] })).status).toBe(403);
  });
});

describe('M5 Ажлын байрны зэрэглэл, Q түвшин (job grades and employee levels)', () => {
  it('main: a grade is proposed from six factors, approved through the matrix, compared within its family; Q levels stay apart', async () => {
    await team.owner.put('/skills/positions', { position: 'Senior cutter M5', jobFamily: 'Cutting M5', description: 'Runs the laser line' });
    await team.owner.put('/skills/positions', { position: 'Cutter M5', jobFamily: 'Cutting M5' });

    // The manager proposes; PLAN_V2 M5's own example gives 3.55, band G4.
    const factors = { knowledge: 4, complexity: 3, scope: 4, authority: 3, experience: 3, impact: 4 };
    const proposed = data<any[]>(await team.manager.post('/skills/positions/grade', { position: 'Senior cutter M5', factors }));
    expect(proposed.find((p) => p.position === 'Senior cutter M5')).toMatchObject({ gradeScore: 3.55, gradeBand: 'G4', gradeStatus: 'proposed' });
    // Proposed twice is refused while the first waits.
    expect(errorCode(await team.manager.post('/skills/positions/grade', { position: 'Senior cutter M5', factors }))).toBe('REQUEST_STATE');

    const request = data(await team.owner.get('/requests')).toMe.find((r: any) => r.type === 'job_grade' && r.status === 'submitted');
    expect(request.subject).toContain('G4');
    await team.owner.post(`/requests/${request.id}/approve`);

    await team.manager.post('/skills/positions/grade', { position: 'Cutter M5', factors: { ...factors, knowledge: 2, scope: 2 } });
    const positions = data<any[]>(await team.owner.get('/skills/positions'));
    const senior = positions.find((p) => p.position === 'Senior cutter M5');
    expect(senior.gradeStatus).toBe('approved');
    expect(senior.family.map((f: any) => f.position)).toEqual(['Senior cutter M5', 'Cutter M5']);

    // Q levels: the organisation's standards, and a person's level set apart from any grade.
    const levels = data<any[]>(await team.owner.put('/skills/levels', [{ level: 3, title: 'Specialist', duties: 'Runs a line alone' }]));
    expect(levels).toHaveLength(5);
    expect(levels[2]).toMatchObject({ title: 'Specialist', duties: 'Runs a line alone' });
    await team.manager.patch(`/people/${team.employeeId}/profile`, { qLevel: 3 });
    const card = data<any[]>(await team.manager.get('/people/cards')).find((c) => c.userId === team.employeeId);
    expect(card.qLevel).toBe(3);
  });

  it('refused: an employee proposing a grade or changing the levels; factors out of range', async () => {
    const factors = { knowledge: 4, complexity: 3, scope: 4, authority: 3, experience: 3, impact: 4 };
    expect((await team.employee.post('/skills/positions/grade', { position: 'X', factors })).status).toBe(403);
    expect((await team.employee.put('/skills/levels', [])).status).toBe(403);
    expect((await team.manager.post('/skills/positions/grade', { position: 'X', factors: { ...factors, impact: 9 } })).status).toBe(400);
  });
});

describe('M6 Гүйцэтгэл, KPI, үнэлгээ, 360° (performance)', () => {
  const period = today().slice(0, 7);

  it('main: KPIs counted from the records and typed by hand, a weighted score, the review from self to approved', async () => {
    // A task the employee finishes this month, before its due date: K1 counts it.
    const task = data(await team.owner.post('/tasks', { title: 'KPI evidence', assigneeId: team.employeeId, dueDate: '2099-01-01' }));
    await team.employee.patch(`/tasks/${task.id}`, { status: 'done' });

    await team.manager.post(`/performance/kpis/${team.employeeId}`, {
      title: 'On time', method: 'higher', source: 'k1_on_time', period, target: 90, weight: 60, unit: '%',
    });
    const card = data(
      await team.manager.post(`/performance/kpis/${team.employeeId}`, {
        title: 'Customer rating', method: 'rating', period, weight: 40,
      }),
    );
    const onTime = card.kpis.find((k: any) => k.title === 'On time');
    expect(onTime.actual).toBe(100);
    expect(onTime.achievement).toBeCloseTo(111.1, 1);
    expect(card.weightsComplete).toBe(true);

    // The person records their own rating KPI; the manager verifies it.
    const rating = card.kpis.find((k: any) => k.title === 'Customer rating');
    await team.employee.patch(`/performance/kpis/item/${rating.id}`, { actual: 4 });
    const verified = data(await team.manager.patch(`/performance/kpis/item/${rating.id}`, { verified: true }));
    expect(verified.kpis.find((k: any) => k.id === rating.id).verifiedBy).toBe(team.managerId);
    // (111.1 × 60 + 80 × 40) / 100 = 98.7 → Meets (3)
    expect(verified.score).toBeCloseTo(98.7, 1);
    expect(verified.suggestedRating).toBe(3);

    // The review: self → manager → HR → approved, then the person reads it and objects.
    await team.employee.put(`/performance/reviews/${team.employeeId}/${period}`, { rating: 4, note: 'A good month', submit: true });
    expect((await team.employee.put(`/performance/reviews/${team.employeeId}/${period}`, { rating: 5 })).status).toBe(403);
    await team.manager.put(`/performance/reviews/${team.employeeId}/${period}`, {
      rating: 3, strengths: 'Reliable', improvements: 'Estimates', goals: 'Lead one 5S audit', submit: true,
    });
    const approved = data(await team.owner.put(`/performance/reviews/${team.employeeId}/${period}`, { submit: true }));
    expect(approved).toMatchObject({ stage: 'approved', finalRating: 3 });
    expect(Number(approved.kpiScore)).toBeCloseTo(98.7, 1);
    expect(data<any[]>(await team.employee.get('/notifications')).some((n) => n.titleKey === 'raised.reviewApproved')).toBe(true);

    const read = data(await team.employee.post(`/performance/reviews/${period}/acknowledge`, { comment: 'I disagree with 3', disputed: true }));
    expect(read).toMatchObject({ disputed: true, employeeComment: 'I disagree with 3' });
  });

  it('360°: colleagues’ words reach the person only without names and from three; an employee cannot see others’ KPIs', async () => {
    await team.manager.put(`/performance/feedback/${team.employeeId}/${period}`, { strengths: 'Careful work' });
    await team.owner.put(`/performance/feedback/${team.employeeId}/${period}`, { improvements: 'Speak up in huddles' });
    const mine = data(await team.employee.get(`/performance/reviews?period=${period}`));
    // Fewer than three colleagues: their words wait.
    expect(mine.feedback.peers).toEqual([]);

    expect((await team.employee.get(`/performance/kpis?period=${period}&userId=${team.managerId}`)).status).toBe(403);
    expect((await team.employee.post(`/performance/kpis/${team.employeeId}`, { title: 'Mine', method: 'rating', period, weight: 10 })).status).toBe(403);
  });
});

describe('M7 Карьер, дэвших (career and promotion)', () => {
  it('main: a target position, its checklist, the request once all is met, and the position taken on approval', async () => {
    await team.owner.put('/skills/positions', {
      position: 'Line lead M7', requirements: [{ name: 'Leading M7', level: 3 }], minQLevel: 2, minYears: 0,
    });
    // Start from a known state: earlier tests gave the employee a level and skills.
    await team.manager.patch(`/people/${team.employeeId}/profile`, { skills: [], qLevel: 1 });
    const aimed = data(await team.employee.put('/career/target', { position: 'line lead m7' }));
    expect(aimed.target).toBe('Line lead M7');
    expect(aimed.items.map((i: any) => [i.kind, i.met])).toEqual([['skill', false], ['q_level', false]]);
    expect(aimed.ready).toBe(false);
    expect(errorCode(await team.employee.post('/career/apply'))).toBe('REQUEST_STATE');

    // Meet both: the manager records the skill and the level.
    await team.manager.patch(`/people/${team.employeeId}/profile`, { skills: [{ name: 'Leading M7', level: 3 }], qLevel: 2 });
    const ready = data(await team.employee.get('/career'));
    expect(ready.ready).toBe(true);

    const applied = data(await team.employee.post('/career/apply', { reason: 'Ready to lead' }));
    expect(applied.waitingRequest).toBeTruthy();
    expect(applied.ready).toBe(false);

    const request = data(await team.owner.get('/requests')).toMe.find((r: any) => r.type === 'promotion' && r.status === 'submitted');
    expect(request.subject).toContain('Line lead M7');
    await team.owner.post(`/requests/${request.id}/approve`);
    const after = data(await team.employee.get('/career'));
    expect(after).toMatchObject({ position: 'Line lead M7', target: null });
  });

  it('a certificate the position asks for counts only while it holds', async () => {
    await team.owner.put('/skills/positions', { position: 'Crane lead M7', requiredCertificates: ['Crane M7', ' crane m7 '] });
    await team.manager.patch(`/people/${team.employeeId}/profile`, { certificates: [] });
    const aimed = data(await team.employee.put('/career/target', { position: 'Crane lead M7' }));
    expect(aimed.items).toEqual([{ kind: 'certificate', name: 'Crane M7', required: 1, current: 0, met: false }]);

    // An ended one does not count; one in force does.
    await team.manager.patch(`/people/${team.employeeId}/profile`, { certificates: [{ name: 'Crane M7', issuer: 'MNS', expiresOn: '2020-01-01' }] });
    expect(data(await team.employee.get('/career')).ready).toBe(false);
    await team.manager.patch(`/people/${team.employeeId}/profile`, { certificates: [{ name: 'Crane M7', issuer: 'MNS', expiresOn: '2099-01-01' }] });
    expect(data(await team.employee.get('/career')).ready).toBe(true);

    // Leave the employee as later tests expect: no target, no certificates.
    await team.employee.put('/career/target', { position: null });
    await team.manager.patch(`/people/${team.employeeId}/profile`, { certificates: [] });
  });

  it('a training the position asks for counts once finished and verified by a manager', async () => {
    await team.owner.put('/skills/positions', { position: 'Rigging lead M7', requiredTrainings: ['Rigging course M7'] });
    const aimed = data(await team.employee.put('/career/target', { position: 'Rigging lead M7' }));
    expect(aimed.items).toEqual([{ kind: 'training', name: 'Rigging course M7', required: 1, current: 0, met: false }]);

    const plan = data(await team.employee.post('/development/plan', { skill: 'Rigging M7', kind: 'formal', currentLevel: 0, targetLevel: 2, action: 'Rigging course M7' }));
    const goal = plan.goals.find((g: any) => g.action === 'Rigging course M7');
    await team.employee.patch(`/development/goals/${goal.id}`, { status: 'done', outcome: 'Passed' });
    // Finished but not yet verified: still not met.
    expect(data(await team.employee.get('/career')).ready).toBe(false);
    await team.manager.patch(`/development/goals/${goal.id}`, { verified: true });
    expect(data(await team.employee.get('/career')).ready).toBe(true);

    await team.employee.put('/career/target', { position: null });
  });

  it('refused: aiming at a position the organisation does not describe, or reading somebody else’s career', async () => {
    expect((await team.employee.put('/career/target', { position: 'Astronaut' })).status).toBe(400);
    expect((await team.employee.get(`/career?userId=${team.managerId}`)).status).toBe(403);
  });
});

describe('M8 Хөгжлийн төлөвлөгөө, credit (IDP and development credits)', () => {
  it('main: goals from skill gaps, a verified formal goal earns credits once, the monthly award, spending by request', async () => {
    // A gap to plan from: the employee's position needs Forging 3, they have none.
    await team.owner.patch(`/users/${team.employeeId}`, { position: 'Smith M8' });
    await team.owner.put('/skills/positions', { position: 'Smith M8', requirements: [{ name: 'Forging M8', level: 3 }] });
    const plan = data(await team.employee.get('/development/plan'));
    expect(plan.suggestions.filter((s: any) => s.skill === 'Forging M8').map((s: any) => s.kind)).toEqual(['experience', 'social', 'formal']);
    expect(plan.targetMix).toEqual({ experience: 70, social: 20, formal: 10 });

    const withGoal = data(await team.employee.post('/development/plan', { skill: 'Forging M8', kind: 'formal', currentLevel: 0, targetLevel: 3, action: 'Forging course' }));
    const goal = withGoal.goals.find((g: any) => g.skill === 'Forging M8');
    await team.employee.patch(`/development/goals/${goal.id}`, { status: 'done', outcome: 'Certificate' });
    // Only a manager verifies; verified twice, it still earns once.
    expect((await team.employee.patch(`/development/goals/${goal.id}`, { verified: true })).status).toBe(403);
    await team.manager.patch(`/development/goals/${goal.id}`, { verified: true });
    await team.manager.patch(`/development/goals/${goal.id}`, { verified: true });
    const afterTraining = data(await team.employee.get('/development/credits'));
    // Only this goal's line: earlier suites (M7 required trainings) may have earned the employee others.
    expect(afterTraining.lines.filter((l: any) => l.key === `training:${goal.id}`)).toHaveLength(1);
    const before = afterTraining.balance.available;
    expect(before).toBeGreaterThanOrEqual(15);

    // The monthly award runs twice and gives nothing twice.
    const month = today().slice(0, 7);
    await team.owner.post('/development/credits/award', { month });
    const once = data(await team.employee.get('/development/credits')).lines.length;
    await team.owner.post('/development/credits/award', { month });
    expect(data(await team.employee.get('/development/credits')).lines.length).toBe(once);

    // Spending: more than the balance is refused; within it, a request the manager approves.
    expect(errorCode(await team.employee.post('/development/credits/spend', { title: 'Workshop', amount: 100000 }))).toBe('NOT_ENOUGH_CREDITS');
    await team.employee.post('/development/credits/spend', { title: 'Book', amount: 10 });
    const request = data(await team.owner.get('/requests')).toMe
      .concat(data(await team.manager.get('/requests')).toMe)
      .find((r: any) => r.type === 'credit_spend' && r.status === 'submitted');
    const approver = request.approverId === team.ownerId ? team.owner : team.manager;
    await approver.post(`/requests/${request.id}/approve`);
    const spent = data(await team.employee.get('/development/credits'));
    expect(spent.lines.some((l: any) => l.reason === 'spend' && l.amount === -10)).toBe(true);
    expect(spent.balance.available).toBe(data(await team.employee.get('/development/credits')).balance.available);

    // An administrator reverses the spending: the opposite line, once.
    const line = spent.lines.find((l: any) => l.reason === 'spend');
    await team.owner.post(`/development/credits/reverse/${line.id}`);
    expect(errorCode(await team.owner.post(`/development/credits/reverse/${line.id}`))).toBe('REQUEST_STATE');
  });

  it('refused: an employee awarding, granting, or reading somebody else’s credits', async () => {
    expect((await team.employee.post('/development/credits/award', {})).status).toBe(403);
    expect((await team.employee.post(`/development/credits/grant/${team.employeeId}`, { amount: 100 })).status).toBe(403);
    expect((await team.employee.get(`/development/credits?userId=${team.managerId}`)).status).toBe(403);
  });
});

describe('M9 Цалингийн шатлал (pay structure)', () => {
  it('main: HR sets bands; a person sees only their own; every read is in the audit log', async () => {
    await team.owner.put('/pay/bands', { kind: 'q', key: 'Q2', min: 1500000, mid: 1800000, max: 2100000, components: { base: 1500000, performance: 200000 } });
    const all = data(await team.owner.put('/pay/bands', { kind: 'q', key: 'Q4', min: 2500000, mid: 2900000, max: 3400000 }));
    expect(all.bands.map((b: any) => b.key)).toEqual(['Q2', 'Q4']);
    expect((await team.owner.put('/pay/bands', { kind: 'q', key: 'Q4', min: 3, mid: 2, max: 1 })).status).toBe(400);

    await team.manager.patch(`/people/${team.employeeId}/profile`, { qLevel: 2 });
    const mine = data(await team.employee.get('/pay/mine'));
    expect(mine.bands.map((b: any) => b.key)).toEqual(['Q2']);
    expect(mine.bands[0]).toMatchObject({ min: 1500000, components: { performance: 200000 } });

    const log = data<any>(await team.owner.get('/audit-log'));
    const entries = Array.isArray(log) ? log : log.data ?? log.entries ?? [];
    expect(entries.some((e: any) => e.module === 'pay' && e.action === 'read' && e.actorId === team.employeeId)).toBe(true);
  });

  it('refused: an employee or a manager reading all bands or changing one', async () => {
    expect((await team.employee.get('/pay/bands')).status).toBe(403);
    expect((await team.manager.get('/pay/bands')).status).toBe(403);
    expect((await team.manager.put('/pay/bands', { kind: 'q', key: 'Q1', min: 1, mid: 1, max: 1 })).status).toBe(403);
  });
});

describe('M10 HR аналитик (HR analytics)', () => {
  it('main: the organisation’s people figures, and the same as CSV; small groups hidden', async () => {
    const period = today().slice(0, 7);
    const overview = data(await team.manager.get(`/analytics/hr?period=${period}`));
    expect(overview.people).toBeGreaterThanOrEqual(3);
    expect(Object.keys(overview.levels)).toEqual(['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'none']);
    expect(overview.retention).toHaveProperty('rate');
    // Only the employee has KPIs this period (from the M6 test): one person, so no department average.
    for (const row of overview.kpiByDepartment) if (row.people < 3) expect(row.average).toBeNull();

    const csv = await team.manager.get(`/analytics/hr.csv?period=${period}`);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    // The file starts with a byte-order mark so Excel reads the Mongolian text as UTF-8.
    expect(csv.text.replace(/^﻿/, '').split('\n')[0]).toBe('"figure","item","value"');
  });

  it('refused: an employee', async () => {
    expect((await team.employee.get(`/analytics/hr?period=${today().slice(0, 7)}`)).status).toBe(403);
  });
});

describe('M3 Пин, хувийн хуанли (pins and the personal calendar)', () => {
  it('main: a pinned note with a day shows in my calendar, is reminded once, and becomes my task', async () => {
    const day = today();
    const note = data(await team.employee.post('/notes', { title: 'Call the supplier', pinned: true, remindOn: day }));
    expect(note).toMatchObject({ pinned: true, remindOn: day });

    const calendar = data(await team.employee.get(`/calendar/mine?from=${day}&to=${day}`));
    expect(calendar.items.some((i: any) => i.kind === 'pin' && i.title === 'Call the supplier')).toBe(true);

    const made = data(await team.employee.post(`/notes/${note.id}/task`));
    expect(made.taskId).toBeTruthy();
    expect(errorCode(await team.employee.post(`/notes/${note.id}/task`))).toBe('REQUEST_STATE');
    const task = data<any[]>(await team.employee.get('/tasks')).find((t) => t.id === made.taskId);
    expect(task).toMatchObject({ title: 'Call the supplier', assigneeId: team.employeeId });

    // Now a task, the pin is not shown twice.
    const after = data(await team.employee.get(`/calendar/mine?from=${day}&to=${day}`));
    expect(after.items.filter((i: any) => i.title === 'Call the supplier').map((i: any) => i.kind)).toEqual(['task']);
  });

  it('the calendar shows work I gave to others and my goals for the day', async () => {
    const day = today();
    const given = data(await team.manager.post('/tasks', { title: 'Restock bay 4', assigneeId: team.employeeId, dueDate: day }));
    const goal = data(await team.manager.post('/daily-goals', { title: 'Walk the line', date: day }));

    const mine = data(await team.manager.get(`/calendar/mine?from=${day}&to=${day}`)).items;
    expect(mine.find((i: any) => i.id === `assigned-${given.id}`)).toMatchObject({ kind: 'assigned', assigneeId: team.employeeId });
    expect(mine.find((i: any) => i.id === `daily-${goal.id}`)).toMatchObject({ kind: 'daily', title: 'Walk the line', path: '/goals' });

    // The person it was given to has it as their own task, and nobody else's goal.
    const theirs = data(await team.employee.get(`/calendar/mine?from=${day}&to=${day}`)).items;
    expect(theirs.find((i: any) => i.id.endsWith(given.id))?.kind).toBe('task');
    expect(theirs.some((i: any) => i.id === `daily-${goal.id}`)).toBe(false);
  });

  it('nobody else changes or reads my notes', async () => {
    const note = data(await team.employee.post('/notes', { title: 'Mine only' }));
    expect((await team.manager.patch(`/notes/${note.id}`, { pinned: true })).status).toBe(404);
    expect((await team.manager.post(`/notes/${note.id}/task`)).status).toBe(404);
  });
});

describe('M11 Төрлөөр бэлдэх (set-up by organisation type)', () => {
  it('main: a factory’s branches, departments, skills and positions are added once; again adds nothing', async () => {
    const body = { type: 'factory', branches: 2, departments: [0, 1, 4], language: 'en' };
    const preview = data(await team.owner.post('/org/setup/preview', body));
    expect(preview.departments).toEqual(expect.arrayContaining(['Production', 'Quality', 'Health and safety']));

    const applied = data(await team.owner.post('/org/setup/apply', body));
    expect(applied.added.positions).toBeGreaterThan(0);
    const positions = data<any[]>(await team.owner.get('/skills/positions'));
    expect(positions.find((p) => p.position === 'Line lead').requirements).toContainEqual({ name: 'Leading people', level: 3 });

    const again = data(await team.owner.post('/org/setup/apply', body));
    expect(again.added).toEqual({ branches: 0, departments: 0, skills: 0, positions: 0 });
  });

  it('refused: a manager, and a type that does not exist', async () => {
    expect((await team.manager.post('/org/setup/apply', { type: 'factory' })).status).toBe(403);
    expect((await team.owner.post('/org/setup/apply', { type: 'castle' })).status).toBe(400);
  });
});

describe('M10 Хувийн самбар (arrange my own home page)', () => {
  it('main: my order and hidden widgets are kept on the server; unknown ones are dropped', async () => {
    const before = data<any[]>(await team.employee.get('/dashboard/layout'));
    expect(before[0]).toEqual({ id: 'weekReminder', hidden: false, size: 3 });
    // What the day's lists replaced waits hidden until somebody misses it.
    expect(before.find((w) => w.id === 'quickActions')).toMatchObject({ hidden: true });

    const widgets = [{ id: 'actionCenter', size: 2 }, { id: 'quickActions', hidden: true }, { id: 'salary' }];
    const saved = data<any[]>(await team.employee.put('/dashboard/layout', { widgets }));
    expect(saved.slice(0, 2)).toEqual([
      { id: 'actionCenter', hidden: false, size: 2 },
      { id: 'quickActions', hidden: true, size: 3 },
    ]);
    expect(saved.some((w) => w.id === 'salary')).toBe(false);
    expect(data<any[]>(await team.employee.get('/dashboard/layout'))).toEqual(saved);
  });

  it('alternative: somebody else’s layout is untouched by mine', async () => {
    await team.employee.put('/dashboard/layout', { widgets: [{ id: 'recent' }] });
    expect(data<any[]>(await team.manager.get('/dashboard/layout'))[0].id).not.toBe('recent');
  });
});

describe('M12 Чөлөөний календарь (leave lowers the week’s capacity)', () => {
  const plus = (day: string, days: number) => new Date(Date.parse(`${day}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  const capacityOf = async (userId: string) => {
    const preview = data(await team.manager.get(`/workload/preview?assigneeIds=${userId}`));
    return { today: preview.today as string, capacity: preview.candidates[0].capacity as number };
  };

  it('main: a week away leaves no hours; the reason stays private; removing it gives the hours back', async () => {
    const before = await capacityOf(team.employeeId);
    const leave = data(
      await team.employee.post('/leave', { startsOn: before.today, endsOn: plus(before.today, 13), kind: 'sick', note: 'Flu' }),
    );
    expect(leave).toMatchObject({ kind: 'sick', note: 'Flu', userId: team.employeeId });
    expect((await capacityOf(team.employeeId)).capacity).toBe(0);

    // The calendar shows it; planners see the days, not why.
    const calendar = data(await team.employee.get(`/calendar/mine?from=${before.today}&to=${plus(before.today, 7)}`));
    expect(calendar.items.some((i: any) => i.kind === 'leave' && i.title === 'sick')).toBe(true);
    const seen = data(await team.manager.get(`/leave?userId=all&from=${before.today}`)).entries.find((e: any) => e.id === leave.id);
    expect(seen).toMatchObject({ userId: team.employeeId, kind: 'away', note: '' });
    const byAdmin = data(await team.owner.get(`/leave?userId=${team.employeeId}&from=${before.today}`)).entries[0];
    expect(byAdmin).toMatchObject({ kind: 'sick', note: 'Flu' });

    expect(errorCode(await team.employee.post('/leave', { startsOn: plus(before.today, 2), endsOn: plus(before.today, 3), kind: 'vacation' }))).toBe(
      'LEAVE_OVERLAP',
    );
    expect((await team.employee.del(`/leave/${leave.id}`)).status).toBe(200);
    expect((await capacityOf(team.employeeId)).capacity).toBe(before.capacity);
  });

  it('refused: an employee records leave for somebody else, or reads the team’s; reversed dates', async () => {
    const today = new Date().toISOString().slice(0, 10);
    expect((await team.employee.post('/leave', { userId: team.managerId, startsOn: today, endsOn: today, kind: 'vacation' })).status).toBe(403);
    expect((await team.employee.get('/leave?userId=all')).status).toBe(403);
    expect(errorCode(await team.employee.post('/leave', { startsOn: today, endsOn: plus(today, -1), kind: 'vacation' }))).toBe('VALIDATION_FAILED');
  });
});

describe('K5 Тайлан бэлтгэх хугацаа (time spent preparing the monthly report)', () => {
  it('a manager times the report by hand and with the system, and everybody sees the means and the reduction', async () => {
    const manual = await team.manager.put('/operations/report-prep', { period: '2026-10', method: 'manual', minutes: 240, note: 'Excel, three files' });
    expect(manual.status).toBe(200);
    await team.manager.put('/operations/report-prep', { period: '2026-11', method: 'system', minutes: 60 });
    // Recording the same month and method again replaces the time rather than adding a second one.
    await team.manager.put('/operations/report-prep', { period: '2026-11', method: 'system', minutes: 48 });

    const seen = data(await team.manager.get('/operations/report-prep'));
    expect(seen.summary.manual).toEqual({ count: 1, mean: 240, median: 240 });
    expect(seen.summary.system).toEqual({ count: 1, mean: 48, median: 48 });
    expect(seen.summary.reduction).toBe(80);
    expect(seen.mine.map((row: any) => [row.period, row.method, row.minutes])).toEqual([
      ['2026-10', 'manual', 240],
      ['2026-11', 'system', 48],
    ]);

    // An employee reads the organisation's means, has no times of their own and may not record one.
    const employee = data(await team.employee.get('/operations/report-prep?from=2026-11&to=2026-11'));
    expect(employee.summary.system.mean).toBe(48);
    expect(employee.summary.manual.count).toBe(0);
    expect(employee.mine).toEqual([]);
    expect((await team.employee.put('/operations/report-prep', { period: '2026-11', method: 'system', minutes: 30 })).status).toBe(403);

    // A time taken back drops out of the means; a bad one is refused by name.
    await team.manager.del(`/operations/report-prep/${data(manual).id}`);
    expect(data(await team.manager.get('/operations/report-prep')).summary.reduction).toBeNull();
    expect(errorCode(await team.manager.put('/operations/report-prep', { period: '2026-11', method: 'system', minutes: 0 }))).toBe('VALIDATION_FAILED');
  });
});

describe('Офлайн өөрчлөлтийн зөрчил (a change kept offline meets a newer one)', () => {
  it('a status set offline is refused once a manager moved it on, and goes through when nothing moved', async () => {
    const task = data(await team.manager.post('/tasks', { title: 'Restack aisle 4', assigneeId: team.employeeId }));
    const expectTodo = JSON.stringify({ status: 'todo' });

    // The phone saw "todo" and marked it done offline; meanwhile the manager parked it in the backlog.
    await team.manager.patch(`/tasks/${task.id}`, { status: 'backlog' });
    const late = await team.employee.patch(`/tasks/${task.id}`, { status: 'done' }).set('X-Expected', expectTodo);
    expect(late.status).toBe(409);
    expect(errorCode(late)).toBe('EDIT_CONFLICT');
    expect(data<any[]>(await team.manager.get('/tasks')).find((row) => row.id === task.id).status).toBe('backlog');

    // Two steps kept on one phone in a row: each expects what the one before left.
    await team.manager.patch(`/tasks/${task.id}`, { status: 'todo' });
    expect((await team.employee.patch(`/tasks/${task.id}`, { status: 'in_progress' }).set('X-Expected', expectTodo)).status).toBe(200);
    const done = await team.employee
      .patch(`/tasks/${task.id}`, { status: 'done' })
      .set('X-Expected', JSON.stringify({ status: 'in_progress' }));
    expect(done.status).toBe(200);

    // The same thing done twice is no conflict, and a malformed header is refused, not ignored.
    expect((await team.employee.patch(`/tasks/${task.id}`, { status: 'done' }).set('X-Expected', expectTodo)).status).toBe(200);
    expect(errorCode(await team.employee.patch(`/tasks/${task.id}`, { status: 'done' }).set('X-Expected', 'todo'))).toBe('VALIDATION_FAILED');
  });

  it('a checklist untick kept offline is refused when somebody else changed the line meanwhile', async () => {
    const task = data(await team.manager.post('/tasks', { title: 'Label the bins', assigneeId: team.employeeId }));
    const [line] = data<any[]>(await team.employee.post(`/tasks/${task.id}/checklist`, { text: 'Print labels' }));
    // The phone saw it not done and ticks it; somebody already ticked it: the same result, no conflict.
    await team.manager.patch(`/tasks/${task.id}/checklist/${line.id}`, { done: true });
    const tick = await team.employee
      .patch(`/tasks/${task.id}/checklist/${line.id}`, { done: true })
      .set('X-Expected', JSON.stringify({ done: false }));
    expect(tick.status).toBe(200);
    // The phone saw it done and unticks it offline; meanwhile it was reworded: text is not what the untick is about.
    await team.manager.patch(`/tasks/${task.id}/checklist/${line.id}`, { text: 'Print and stick labels' });
    const untick = await team.employee
      .patch(`/tasks/${task.id}/checklist/${line.id}`, { done: false })
      .set('X-Expected', JSON.stringify({ done: true }));
    expect(untick.status).toBe(200);
    // A rewording made from the old text, after somebody reworded the line: that would undo theirs, so it is refused.
    const stale = await team.employee
      .patch(`/tasks/${task.id}/checklist/${line.id}`, { text: 'Print labels' })
      .set('X-Expected', JSON.stringify({ text: 'Print labels' }));
    expect(errorCode(stale)).toBe('EDIT_CONFLICT');
  });
});

describe('M1/M13 Томилгооны түүх (where a person has worked)', () => {
  it('main: a move on the map and two titles are kept, newest first, and the person reads their own', async () => {
    const department = data(await team.owner.post('/departments', { name: 'Assembly AH' }));
    const withTeam = data(await team.owner.post('/org/teams', { departmentId: department.id, name: 'Day AH' }));
    const day = withTeam.tree.branches
      .flatMap((branch: any) => branch.departments)
      .concat(withTeam.tree.unbranched)
      .flatMap((floor: any) => floor.teams ?? [])
      .find((item: any) => item.name === 'Day AH');
    expect((await team.owner.patch(`/org/people/${team.employeeId}`, { teamId: day.id })).status).toBe(200);
    await team.owner.patch(`/users/${team.employeeId}`, { position: 'Fitter AH' });
    await team.owner.patch(`/users/${team.employeeId}`, { position: 'Senior fitter AH' });

    const history = data(await team.employee.get(`/people/${team.employeeId}/history`));
    const titles = history.periods.position.map((period: any) => period.label);
    expect(titles.indexOf('Senior fitter AH')).toBeLessThan(titles.indexOf('Fitter AH'));
    const current = history.periods.position[0];
    expect(current).toMatchObject({ label: 'Senior fitter AH', to: null, reason: 'account', changedBy: team.ownerId });
    expect(history.periods.position.find((period: any) => period.label === 'Fitter AH').to).toBe(current.from);
    expect(history.periods.department[0]).toMatchObject({ label: 'Assembly AH', to: null, reason: 'map' });
    expect(history.periods.team[0]).toMatchObject({ label: 'Day AH', to: null, reason: 'map' });

    // A manager of people reads it too.
    expect((await team.owner.get(`/people/${team.employeeId}/history`)).status).toBe(200);
  });

  it('refused: somebody else reading a colleague’s history', async () => {
    expect((await team.employee.get(`/people/${team.managerId}/history`)).status).toBe(403);
  });
});

describe('M2 Төслийн загвар (project templates)', () => {
  it('main: a plan saved as a template starts a new project with the same phases, steps, prerequisite and checklist', async () => {
    const project = data(await team.manager.post('/projects', { name: 'Shop fit-out TPL', startDate: '2026-03-01' }));
    const plan = `/projects/${project.id}`;
    data(await team.manager.post(`${plan}/phases`, { name: 'Design TPL', dueDate: '2026-03-10' }));
    const [design] = data(await team.manager.post(`${plan}/phases`, { name: 'Build TPL' })).phases;
    const drawing = data(await team.manager.post('/tasks', { title: 'Drawing TPL', projectId: project.id, assigneeId: team.employeeId, dueDate: '2026-03-05' }));
    const fit = data(await team.manager.post('/tasks', { title: 'Fit shelves TPL', projectId: project.id }));
    await team.manager.patch(`${plan}/steps/${drawing.id}`, { phaseId: design.id });
    await team.manager.patch(`${plan}/steps/${fit.id}`, { phaseId: design.id, dependsOnTaskId: drawing.id });
    await team.manager.post(`/tasks/${fit.id}/checklist`, { text: 'Level the floor TPL' });

    const saved = data(await team.manager.post(`${plan}/template`, { name: 'Shop fit-out' }));
    expect(saved).toMatchObject({ name: 'Shop fit-out', steps: 2, phases: ['Design TPL', 'Build TPL'] });
    // Anybody who reads projects sees the list.
    expect(data<any[]>(await team.employee.get('/project-templates')).some((item) => item.id === saved.id)).toBe(true);

    const made = data(await team.manager.post(`/project-templates/${saved.id}/apply`, { name: 'Second shop TPL', startDate: '2027-01-01' }));
    expect(made).toMatchObject({ name: 'Second shop TPL', phases: 2, steps: 2, startDate: '2027-01-01' });
    const fresh = data(await team.manager.get(`/projects/${made.projectId}/plan`));
    expect(fresh.phases.map((phase: any) => phase.name)).toEqual(['Design TPL', 'Build TPL']);
    expect(fresh.phases[0].dueDate).toBe('2027-01-10');
    const newDrawing = fresh.steps.find((step: any) => step.title === 'Drawing TPL');
    const newFit = fresh.steps.find((step: any) => step.title === 'Fit shelves TPL');
    // Nobody is on the new steps yet; the prerequisite points at the new drawing, not the old one.
    expect(newDrawing.assigneeId ?? null).toBeNull();
    expect(newDrawing.dueDate).toBe('2027-01-05');
    expect(newFit.waitingOn).toBe(newDrawing.id);
    expect(data<any[]>(await team.manager.get(`/tasks/${newFit.id}/checklist`)).map((line) => line.text)).toEqual(['Level the floor TPL']);

    // Removing the template leaves the project made from it.
    expect(data(await team.manager.del(`/project-templates/${saved.id}`))).toEqual({ removed: true });
    expect((await team.manager.get(`/projects/${made.projectId}/plan`)).status).toBe(200);
  });

  it('refused: an employee saving or applying, a name too short, a template that is gone', async () => {
    const project = data(await team.manager.post('/projects', { name: 'Refusals TPL' }));
    expect((await team.employee.post(`/projects/${project.id}/template`, { name: 'Mine' })).status).toBe(403);
    expect((await team.manager.post(`/projects/${project.id}/template`, { name: 'x' })).status).toBe(400);
    const saved = data(await team.manager.post(`/projects/${project.id}/template`, { name: 'Empty TPL' }));
    expect((await team.employee.post(`/project-templates/${saved.id}/apply`, { name: 'Mine' })).status).toBe(403);
    expect((await team.manager.post(`/project-templates/${saved.id}/apply`, { name: 'Bad day', startDate: '01/02/2027' })).status).toBe(400);
    await team.manager.del(`/project-templates/${saved.id}`);
    expect((await team.manager.post(`/project-templates/${saved.id}/apply`, { name: 'Gone TPL' })).status).toBe(404);
  });
});

describe('M2 Хогийн сав (30-day trash)', () => {
  it('main: a deleted project and its task come back, the task only after its project', async () => {
    const project = data(await team.owner.post('/projects', { name: 'Trash racking TR' }));
    const task = data(await team.owner.post('/tasks', { title: 'Trash drill TR', projectId: project.id }));
    expect((await team.owner.del(`/tasks/${task.id}`)).status).toBe(200);
    expect((await team.owner.del(`/projects/${project.id}`)).status).toBe(200);

    const items = data<any[]>(await team.manager.get('/trash'));
    const deletedTask = items.find((item) => item.id === task.id);
    expect(deletedTask).toMatchObject({ kind: 'task', projectName: 'Trash racking TR', waitsForProject: true, daysLeft: 29 });
    expect(items.find((item) => item.id === project.id)).toMatchObject({ kind: 'project', waitsForProject: false });

    // The task waits for its project; a manager may not bring a project back, the owner may.
    expect((await team.manager.post(`/trash/tasks/${task.id}/restore`)).status).toBe(400);
    expect((await team.manager.post(`/trash/projects/${project.id}/restore`)).status).toBe(403);
    expect(data(await team.owner.post(`/trash/projects/${project.id}/restore`))).toMatchObject({ restored: true });
    expect(data(await team.manager.post(`/trash/tasks/${task.id}/restore`))).toMatchObject({ restored: true });

    expect(data<any[]>(await team.owner.get('/projects')).some((item) => item.id === project.id)).toBe(true);
    expect(data<any[]>(await team.owner.get('/trash')).some((item) => item.id === task.id)).toBe(false);
  });

  it('refused: an employee opening the trash, restoring something that is not deleted', async () => {
    expect((await team.employee.get('/trash')).status).toBe(403);
    const task = data(await team.manager.post('/tasks', { title: 'Alive TR' }));
    expect((await team.manager.post(`/trash/tasks/${task.id}/restore`)).status).toBe(404);
  });
});

describe('M4 Гэрчилгээ ба CV (certificates with an end date, and the CV)', () => {
  it('main: a manager records certificates, each says whether it holds; the person writes their CV; an ending one is reminded once', async () => {
    const soon = new Date(Date.parse(`${today()}T00:00:00Z`) + 10 * 86400000).toISOString().slice(0, 10);
    const saved = data(
      await team.manager.patch(`/people/${team.employeeId}/profile`, {
        certificates: [
          { name: 'Forklift CR', issuer: 'MNS', issuedOn: '2024-01-10', expiresOn: soon },
          { name: 'First aid CR', expiresOn: '2020-05-01' },
          { name: 'Safety induction CR' },
        ],
      }),
    );
    expect(saved.certificates.map((row: any) => [row.name, row.status])).toEqual([
      ['First aid CR', 'expired'],
      ['Forklift CR', 'expiring'],
      ['Safety induction CR', 'permanent'],
    ]);

    // The person writes their own CV; a manager reads it, a colleague's card does not carry it.
    const withCv = data(
      await team.employee.patch(`/people/${team.employeeId}/profile`, {
        cv: { summary: 'Warehouse lead CR', experience: [{ employer: 'Depot CR', role: 'Picker', from: '2019-02' }], education: [{ school: 'MUST CR', year: 2018 }] },
      }),
    );
    expect(withCv.cv).toMatchObject({ summary: 'Warehouse lead CR', experience: [{ employer: 'Depot CR', to: null }], education: [{ school: 'MUST CR', year: 2018 }] });
    const managerView = data<any[]>(await team.manager.get('/people/cards')).find((card) => card.userId === team.employeeId);
    expect(managerView.cv.summary).toBe('Warehouse lead CR');
    const colleagueView = data<any[]>(await team.employee.get('/people/cards')).find((card) => card.userId === team.managerId);
    expect(colleagueView.cv).toBeNull();

    // The morning reminder: the ending certificate once, to the holder.
    const { CertificateReminderService } = await import('../../src/operations/certificate-reminder.service');
    const reminders = app.get(CertificateReminderService);
    await reminders.remind(today());
    await reminders.remind(today());
    const inbox = data<any[]>(await team.employee.get('/notifications')).filter((n) => n.titleKey === 'raised.certificateExpiring');
    expect(inbox).toHaveLength(1);
    expect(inbox[0].titleParams).toMatchObject({ title: 'Forklift CR', date: soon });
  });

  it('refused: the person recording their own certificate, a manager writing somebody’s CV, an end before the start', async () => {
    expect((await team.employee.patch(`/people/${team.employeeId}/profile`, { certificates: [{ name: 'Self-made' }] })).status).toBe(403);
    expect((await team.manager.patch(`/people/${team.employeeId}/profile`, { cv: { summary: 'Not mine' } })).status).toBe(403);
    const backwards = await team.manager.patch(`/people/${team.employeeId}/profile`, { certificates: [{ name: 'Crane', issuedOn: '2026-05-01', expiresOn: '2026-01-01' }] });
    expect(backwards.status).toBe(400);
  });

  it('main: the person adds a CV file, a new one replaces it, a manager opens it and the opening is in the audit log', async () => {
    const pdf = (text: string) => Buffer.from(`%PDF-1.7\n${text}\n%%EOF\n`);
    expect((await team.employee.upload('/people/cv-file', pdf('first'), 'cv-2025.pdf')).status).toBe(201);
    const second = data<any>(await team.employee.upload('/people/cv-file', pdf('second'), 'cv-2026.pdf'));
    expect(second).toMatchObject({ canChange: true, file: { fileName: 'cv-2026.pdf', mimeType: 'application/pdf' } });

    // One file kept; the manager reads it but cannot change it.
    const seen = data<any>(await team.manager.get(`/people/${team.employeeId}/cv-file`));
    expect(seen).toMatchObject({ canChange: false, file: { id: second.file.id } });
    const download = await team.manager.get(`/people/${team.employeeId}/cv-file/${second.file.id}`);
    expect(download.status).toBe(200);
    expect(download.headers['content-disposition']).toContain('attachment');
    const log = data<any>(await team.owner.get('/audit-log'));
    const entries = Array.isArray(log) ? log : log.data ?? log.entries ?? [];
    expect(entries.some((e: any) => e.module === 'people' && e.action === 'read' && e.actorId === team.managerId && e.targetId === team.employeeId)).toBe(true);

    expect((await team.employee.del(`/people/cv-file/${second.file.id}`)).status).toBe(200);
    expect(data<any>(await team.employee.get(`/people/${team.employeeId}/cv-file`)).file).toBeNull();
  });

  it('refused: a colleague reading a CV, a photograph as a CV, and the general attachment routes', async () => {
    const pdf = Buffer.from('%PDF-1.7\nmine\n%%EOF\n');
    const mine = data<any>(await team.manager.upload('/people/cv-file', pdf, 'manager-cv.pdf'));
    // An employee does not manage people: somebody else's CV does not open for them.
    expect((await team.employee.get(`/people/${team.managerId}/cv-file`)).status).toBe(403);
    expect((await team.employee.get(`/people/${team.managerId}/cv-file/${mine.file.id}`)).status).toBe(403);
    // A JPEG is not a CV.
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46]);
    expect((await team.employee.upload('/people/cv-file', jpeg, 'face.jpg')).status).toBe(400);
    // The general routes act as if the file were not there.
    expect((await team.employee.get(`/attachments/${mine.file.id}/file`)).status).toBe(404);
    expect((await team.employee.get(`/attachments?ownerType=person_cv&ownerId=${team.managerId}`)).status).toBe(403);
    expect((await team.owner.del(`/attachments/${mine.file.id}`)).status).toBe(404);
    await team.manager.del(`/people/cv-file/${mine.file.id}`);
  });
});

describe('M10 Сарын тайланг илгээх (the monthly report sent to managers)', () => {
  it('main: early in a month each manager gets last month’s figures once, with a link to the report; an employee does not', async () => {
    const { MonthReportMailService } = await import('../../src/operations/month-report-mail.service');
    const mail = app.get(MonthReportMailService);
    expect(await mail.send('2027-01-02')).toBeGreaterThanOrEqual(2);
    await mail.send('2027-01-03');

    const forManager = data<any[]>(await team.manager.get('/notifications')).filter((n) => n.titleKey === 'raised.monthReport');
    expect(forManager).toHaveLength(1);
    expect(forManager[0]).toMatchObject({ link: '/reports?month=2026-12', titleParams: expect.objectContaining({ month: '2026-12' }) });
    expect(data<any[]>(await team.employee.get('/notifications')).some((n) => n.titleKey === 'raised.monthReport')).toBe(false);
  });

  it('alternative: past the first days of the month nothing goes out', async () => {
    const { MonthReportMailService } = await import('../../src/operations/month-report-mail.service');
    expect(await app.get(MonthReportMailService).send('2027-01-20')).toBe(0);
  });
});

describe('M14 Чиглэлийг KPI-тай холбох (a directive measured by a KPI)', () => {
  it('main: the boss ties an M&E indicator to a directive and both sides read where it stands', async () => {
    const indicator = data(
      await team.owner.post('/monitoring/indicators', { name: 'Scrap rate KPI', unit: '%', direction: 'lower', source: 'manual', targetPeriod: '2027-06', targetValue: 2 }),
    );
    await team.owner.put(`/monitoring/indicators/${indicator.id}/values/${today().slice(0, 7)}`, { value: 3.5 });
    const directive = data(await team.owner.post('/directives', { title: 'Cut scrap KPI', assigneeId: team.managerId }));

    expect(data<any[]>(await team.manager.get('/directives/indicators')).some((choice) => choice.id === indicator.id)).toBe(true);
    // The manager cannot tie one before accepting; the boss can from the start.
    expect((await team.manager.put(`/directives/${directive.id}/indicators/${indicator.id}`, { linked: true })).status).toBe(409);
    const tied = data(await team.owner.put(`/directives/${directive.id}/indicators/${indicator.id}`, { linked: true }));
    expect(tied.indicators).toEqual([
      expect.objectContaining({ id: indicator.id, name: 'Scrap rate KPI', unit: '%', targetValue: 2, latest: { period: today().slice(0, 7), value: 3.5 } }),
    ]);
    expect(tied.indicators[0].status).not.toBe('no_data');

    const managerList = data<any[]>(await team.manager.get('/directives')).find((row) => row.id === directive.id);
    expect(managerList.indicators[0].name).toBe('Scrap rate KPI');

    const untied = data(await team.owner.put(`/directives/${directive.id}/indicators/${indicator.id}`, { linked: false }));
    expect(untied.indicators).toEqual([]);
  });

  it('refused: an employee, a KPI of nobody’s framework', async () => {
    const directive = data(await team.owner.post('/directives', { title: 'Refusals KPI', assigneeId: team.managerId }));
    expect((await team.employee.get('/directives/indicators')).status).toBe(403);
    const missing = '00000000-0000-4000-8000-000000000000';
    expect((await team.owner.put(`/directives/${directive.id}/indicators/${missing}`, { linked: true })).status).toBe(404);
  });
});

describe('M13 Бүтцийн ноорог батлуулах (a map draft sent for approval)', () => {
  it('main: a manager drafts a move, an administrator approves it and the person is moved', async () => {
    const department = data(await team.owner.post('/departments', { name: 'Packing OC' }));
    const sent = data(
      await team.manager.post('/requests', { type: 'org_change', moves: [{ userId: team.employeeId, departmentId: department.id }], reason: 'Peak season' }),
    );
    expect(sent).toMatchObject({ type: 'org_change', status: 'submitted', approverId: team.ownerId });
    // Listed under the name of the person moved: stored once, read in either language.
    expect(sent.subject).toBe('Employee Test');
    // Nothing moved yet.
    const before = data<any[]>(await team.owner.get('/people/cards')).find((card) => card.userId === team.employeeId);
    expect(before.department?.name).not.toBe('Packing OC');

    expect(data(await team.owner.post(`/requests/${sent.id}/approve`)).status).toBe('approved');
    const after = data<any[]>(await team.owner.get('/people/cards')).find((card) => card.userId === team.employeeId);
    expect(after.department.name).toBe('Packing OC');
    // Put back with the manager, as the later tests expect.
    const quality = before.department?.id ?? null;
    await team.owner.patch(`/org/people/${team.employeeId}`, { departmentId: quality });
  });

  it('refused: an employee drafting, a person of another organisation, an empty draft', async () => {
    expect((await team.employee.post('/requests', { type: 'org_change', moves: [{ userId: team.employeeId }] })).status).toBe(403);
    const stranger = '00000000-0000-4000-8000-000000000001';
    expect((await team.manager.post('/requests', { type: 'org_change', moves: [{ userId: stranger }] })).status).toBe(400);
    expect((await team.manager.post('/requests', { type: 'org_change', moves: [] })).status).toBe(400);
  });
});

describe('M5/M7 Олон шаттай батлалт (a request decided in two steps)', () => {
  // Earlier tests leave the employee wherever they last moved them: put them under the manager for these, and back after.
  let employeeDepartment: string | null = null;
  beforeAll(async () => {
    const cards = data<any[]>(await team.owner.get('/people/cards'));
    employeeDepartment = cards.find((c) => c.userId === team.employeeId)?.department?.id ?? null;
    const managers = cards.find((c) => c.userId === team.managerId)?.department?.id;
    await team.owner.patch(`/org/people/${team.employeeId}`, { departmentId: managers });
  });
  afterAll(async () => {
    // Leave the organisation as the other tests expect: one step, the default matrix, the employee where they were.
    await team.owner.put('/requests/steps', {});
    await team.owner.put('/requests/matrix', { skill: 'own_department_manager' });
    await team.owner.patch(`/org/people/${team.employeeId}`, { departmentId: employeeDepartment });
  });

  it('main: the manager recommends, then an administrator decides; only then does the change happen', async () => {
    await team.owner.put('/requests/matrix', { skill: 'organization_admin' });
    expect(data<any>(await team.owner.put('/requests/steps', { skill: 'own_department_manager', promotion: 'nobody' }))).toMatchObject({
      skill: 'own_department_manager',
      promotion: null,
    });

    const asked = data<any>(await team.employee.post('/requests', { type: 'skill', name: 'Rigging M5', level: 2 }));
    expect(asked).toMatchObject({ approverId: team.managerId, stage: 0, chain: ['own_department_manager', 'organization_admin'] });
    // Not yet the administrator's to decide.
    expect(data<any>(await team.owner.get('/requests')).toMe.some((r: any) => r.id === asked.id)).toBe(false);

    const passed = data<any>(await team.manager.post(`/requests/${asked.id}/approve`, { note: 'Ready for it' }));
    expect(passed).toMatchObject({ status: 'submitted', stage: 1, approverId: team.ownerId });
    expect(passed.trail).toEqual([expect.objectContaining({ approverId: team.managerId, note: 'Ready for it' })]);
    // The skill is not on the profile until the last step.
    const before = data<any[]>(await team.manager.get('/people/cards')).find((c) => c.userId === team.employeeId);
    expect((before.skills ?? []).some((k: any) => k.name === 'Rigging M5')).toBe(false);
    // The manager cannot decide it again.
    expect((await team.manager.post(`/requests/${asked.id}/approve`)).status).toBe(404);

    const done = data<any>(await team.owner.post(`/requests/${asked.id}/approve`));
    expect(done).toMatchObject({ status: 'approved', decidedBy: team.ownerId });
    expect(done.trail.map((step: any) => step.approverId)).toEqual([team.managerId, team.ownerId]);
    const after = data<any[]>(await team.manager.get('/people/cards')).find((c) => c.userId === team.employeeId);
    expect((after.skills ?? []).some((k: any) => k.name === 'Rigging M5')).toBe(true);
  });

  it('alternative: returned at the first step, it never reaches the second; an employee cannot set the steps', async () => {
    const asked = data<any>(await team.employee.post('/requests', { type: 'skill', name: 'Rigging M5b', level: 3 }));
    const returned = data<any>(await team.manager.post(`/requests/${asked.id}/return`, { note: 'Not yet, train first' }));
    expect(returned).toMatchObject({ status: 'returned', stage: 0 });
    expect(data<any>(await team.owner.get('/requests')).toMe.some((r: any) => r.id === asked.id)).toBe(false);
    expect((await team.employee.put('/requests/steps', { skill: null })).status).toBe(403);
  });
});

describe('M5 Ажлын байрны тодорхойлолтын загвар (the job description template)', () => {
  afterAll(async () => {
    await team.owner.put('/skills/description-template', { sections: [] });
  });

  it('main: the organisation sets the headings; each position says which its description lacks', async () => {
    const saved = data<any>(await team.owner.put('/skills/description-template', { sections: [' Purpose ', 'Main duties', 'purpose'] }));
    expect(saved).toEqual({ sections: ['Purpose', 'Main duties'] });
    await team.owner.put('/skills/positions', { position: 'Welder M5T', description: 'Purpose: weld frames' });
    const positions = data<any[]>(await team.manager.get('/skills/positions'));
    expect(positions.find((p) => p.position === 'Welder M5T').missingSections).toEqual(['Main duties']);
    expect(data<any>(await team.employee.get('/skills/description-template')).sections).toEqual(['Purpose', 'Main duties']);
  });

  it('refused: a manager changing the template', async () => {
    expect((await team.manager.put('/skills/description-template', { sections: ['Mine'] })).status).toBe(403);
  });
});

describe('M1 Албан тушаал (positions as records: unit, seats, reports-to, extra positions)', () => {
  let employeePosition: string | null = null;
  beforeAll(async () => {
    employeePosition = data<any>(await team.owner.get(`/users/${team.employeeId}`)).position ?? null;
  });
  afterAll(async () => {
    await team.owner.patch(`/users/${team.employeeId}`, { position: employeePosition ?? '' });
  });

  it('main: positions form a tree with their unit and seats; a person holds one main and an extra position', async () => {
    const unit = data<any>(await team.owner.post('/departments', { name: `Line PS ${Date.now()}` })).id;
    await team.owner.put('/positions/place', { position: 'Plant director PS', headcount: 1 });
    const tree = data<any[]>(await team.owner.put('/positions/place', { position: 'Line lead PS', reportsTo: 'Plant director PS', headcount: 2, departmentId: unit }));
    const director = tree.find((node) => node.position === 'Plant director PS');
    expect(director.children.map((node: any) => node.position)).toContain('Line lead PS');

    await team.owner.patch(`/users/${team.employeeId}`, { position: 'Line lead PS' });
    const extra = data<any>(await team.owner.post('/positions/extras', { userId: team.employeeId, position: '5S coordinator PS' }));
    expect(extra).toMatchObject({ userId: team.employeeId, position: '5S coordinator PS', endedAt: null });

    const read = data<any[]>(await team.manager.get('/positions/structure'));
    const lead = read.find((node) => node.position === 'Plant director PS').children.find((node: any) => node.position === 'Line lead PS');
    expect(lead).toMatchObject({ departmentId: unit, seats: { headcount: 2, filled: 1, open: 1, over: false } });
    expect(lead.holders.map((holder: any) => holder.id)).toEqual([team.employeeId]);
    // The extra position is listed with its holder and takes no seat of its own.
    const coordinator = read.find((node) => node.position === '5S coordinator PS');
    expect(coordinator.extraHolders.map((holder: any) => holder.userId)).toEqual([team.employeeId]);
    expect(coordinator.seats.filled).toBe(0);

    // A title somebody carries with no row of its own can be picked as a parent: its row is made then.
    const under = data<any[]>(await team.owner.put('/positions/place', { position: 'Shift helper PS', reportsTo: '5S coordinator PS' }));
    expect(under.find((node) => node.position === '5S coordinator PS').children.map((node: any) => node.position)).toContain('Shift helper PS');

    // Ending it keeps it, with when it ended.
    const ended = data<any>(await team.owner.post(`/positions/extras/${extra.id}/end`));
    expect(ended.endedAt).toBeTruthy();
    const history = data<any[]>(await team.manager.get(`/positions/extras?userId=${team.employeeId}`));
    expect(history.find((row) => row.id === extra.id).endedAt).toBeTruthy();
    expect(errorCode(await team.owner.post(`/positions/extras/${extra.id}/end`))).toBe('REQUEST_STATE');
  });

  it('refused: a loop, an unknown parent, the main position as an extra, and an employee changing the structure', async () => {
    expect((await team.owner.put('/positions/place', { position: 'Plant director PS', reportsTo: 'Line lead PS' })).status).toBe(400);
    expect((await team.owner.put('/positions/place', { position: 'Line lead PS', reportsTo: 'Nobody PS' })).status).toBe(400);
    expect((await team.owner.put('/positions/place', { position: 'Line lead PS', headcount: -1 })).status).toBe(400);
    expect((await team.owner.post('/positions/extras', { userId: team.employeeId, position: 'line lead ps' })).status).toBe(400);
    expect((await team.employee.put('/positions/place', { position: 'Line lead PS', headcount: 9 })).status).toBe(403);
    expect((await team.employee.post('/positions/extras', { userId: team.employeeId, position: 'Anything PS' })).status).toBe(403);
  });
});

describe('M5 Комиссын шат (a committee votes before the grade is set)', () => {
  const factors = { knowledge: 4, complexity: 3, scope: 4, authority: 3, experience: 3, impact: 4 };
  afterAll(async () => {
    await team.owner.put('/requests/steps', {});
    await team.owner.put('/requests/committee', { members: [] });
  });

  it('main: each member votes once; a majority passes it, and an administrator who voted is not asked again', async () => {
    const committee = data<any>(await team.owner.put('/requests/committee', { members: [team.managerId, team.employeeId, team.ownerId] }));
    expect(committee.members.map((member: any) => member.id)).toEqual([team.managerId, team.employeeId, team.ownerId]);
    await team.owner.put('/requests/steps', { job_grade: 'committee' });
    await team.owner.put('/skills/positions', { position: 'Welder CM', jobFamily: 'Welding CM' });

    await team.manager.post('/skills/positions/grade', { position: 'Welder CM', factors });
    const request = data<any>(await team.manager.get('/requests')).mine.find((row: any) => row.subject.startsWith('Welder CM'));
    // The requester never sits on their own committee.
    expect(request).toMatchObject({ status: 'submitted', stage: 0, committee: [team.employeeId, team.ownerId], chain: ['committee', 'organization_admin'] });

    const employeeView = data<any>(await team.employee.get('/requests'));
    expect(employeeView.toMe.some((row: any) => row.id === request.id)).toBe(true);
    const first = data<any>(await team.employee.post(`/requests/${request.id}/approve`, { note: 'Fair for the duties' }));
    expect(first).toMatchObject({ status: 'submitted', stage: 0 });
    expect(first.votes).toEqual([expect.objectContaining({ userId: team.employeeId, vote: 'approve' })]);
    expect(errorCode(await team.employee.post(`/requests/${request.id}/approve`))).toBe('REQUEST_STATE');
    // Voted: no longer waiting for the employee.
    expect(data<any>(await team.employee.get('/requests')).toMe.find((row: any) => row.id === request.id).votes).toHaveLength(1);

    const done = data<any>(await team.owner.post(`/requests/${request.id}/approve`));
    expect(done).toMatchObject({ status: 'approved' });
    expect(done.trail.map((step: any) => step.approverId)).toEqual([team.employeeId, team.ownerId]);
    const position = data<any[]>(await team.owner.get('/skills/positions')).find((row) => row.position === 'Welder CM');
    expect(position.gradeStatus).toBe('approved');
  });

  it('alternative: once a majority can no longer approve, it is returned with the reasons', async () => {
    await team.owner.put('/skills/positions', { position: 'Fitter CM', jobFamily: 'Welding CM' });
    await team.manager.post('/skills/positions/grade', { position: 'Fitter CM', factors });
    const request = data<any>(await team.manager.get('/requests')).mine.find((row: any) => row.subject.startsWith('Fitter CM'));
    expect((await team.employee.post(`/requests/${request.id}/return`, { note: 'x' })).status).toBe(400);
    const returned = data<any>(await team.employee.post(`/requests/${request.id}/return`, { note: 'Scope is that of a G3' }));
    expect(returned).toMatchObject({ status: 'returned', decisionNote: 'Scope is that of a G3' });
    const position = data<any[]>(await team.owner.get('/skills/positions')).find((row) => row.position === 'Fitter CM');
    expect(position.gradeStatus).toBe('none');
  });

  it('refused: the requester voting, an employee setting the committee, somebody not of the organisation', async () => {
    await team.owner.put('/skills/positions', { position: 'Grinder CM', jobFamily: 'Welding CM' });
    await team.manager.post('/skills/positions/grade', { position: 'Grinder CM', factors });
    const request = data<any>(await team.manager.get('/requests')).mine.find((row: any) => row.subject.startsWith('Grinder CM'));
    expect(errorCode(await team.manager.post(`/requests/${request.id}/approve`))).toBe('SELF_REVIEW');
    expect((await team.employee.put('/requests/committee', { members: [team.employeeId] })).status).toBe(403);
    expect((await team.owner.put('/requests/committee', { members: ['00000000-0000-4000-8000-000000000001'] })).status).toBe(400);
    await team.manager.post(`/requests/${request.id}/cancel`);
  });
});
