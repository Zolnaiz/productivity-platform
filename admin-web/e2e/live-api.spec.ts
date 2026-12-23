import { expect, Page, test } from '@playwright/test';
import { apiHeaders, apiUrl, firstZone } from './support/session';

/**
 * What the editor saves, read back from a real server.
 *
 * The demo-mode suite cannot see a save that never leaves the browser, and
 * three of them did not: every save of an audited plan was refused with a 400,
 * the audit layers and the spaghetti routes were never sent at all, and in
 * development a refused save was quietly kept in demo storage instead. Each
 * looked saved on screen. This changes a thing, reloads the page, and looks.
 *
 * Needs the API and the seed (`npm run seed` in backend), so it runs only
 * when asked: E2E_LIVE_API=true. The credentials are the seed's own test
 * account; E2E_EMAIL and E2E_PASSWORD point it elsewhere.
 */
test.skip(process.env.E2E_LIVE_API !== 'true', 'needs the API and the seed; set E2E_LIVE_API=true');

const email = process.env.E2E_EMAIL || 'owner@example.com';
const password = process.env.E2E_PASSWORD || 'Password123';

const signIn = async (page: Page) => {
  // English, chosen here rather than assumed: the labels below are the
  // English ones, and the workspace's own language may be Mongolian.
  await page.addInitScript(() => localStorage.setItem('app-language', 'en'));
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('input[type="password"]').press('Enter');
  await expect(page).toHaveURL(/\/dashboard$/);
};

/** Waits for the editor's debounced background save to reach the server. */
const planSaved = (page: Page) =>
  page.waitForResponse(
    (response) => /\/five-s-layouts?(\/[^/]+)?$/.test(new URL(response.url()).pathname) && response.request().method() === 'PATCH',
  );

test('a zone renamed in the editor is still renamed after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/fives?view=map');

  const name = page.getByLabel('Zone name');
  const original = await name.inputValue();
  const renamed = `${original} (live check)`;

  const saved = planSaved(page);
  await name.fill(renamed);
  expect((await saved).status()).toBe(200);

  await page.reload();
  await expect(page.getByLabel('Zone name')).toHaveValue(renamed);

  // Put back as it was.
  const restored = planSaved(page);
  await page.getByLabel('Zone name').fill(original);
  expect((await restored).status()).toBe(200);
});

test('an audit layer renamed on the plan is still renamed after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/fives?view=map');

  const layer = page.getByLabel('Name of layer 1');
  const original = await layer.inputValue();

  const saved = planSaved(page);
  await layer.fill('Operator (live check)');
  expect((await saved).status()).toBe(200);

  await page.reload();
  await expect(page.getByLabel('Name of layer 1')).toHaveValue('Operator (live check)');

  const restored = planSaved(page);
  await page.getByLabel('Name of layer 1').fill(original);
  expect((await restored).status()).toBe(200);
});

test('a 5S register row typed in is still there after a reload', async ({ page }) => {
  await signIn(page);
  // The registers have a tab of their own, named in the address.
  await page.goto('/fives?view=registers');

  const marker = `Live check ${Date.now()}`;
  await page.getByRole('button', { name: 'Add row' }).first().click();
  const saved = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/five-s-guidelines') && response.request().method() === 'PATCH',
  );
  await page.getByPlaceholder('A01 - Reception').last().fill(marker);
  expect((await saved).status()).toBe(200);

  await page.reload();
  const row = page.locator('tr', { has: page.locator(`input[value="${marker}"]`) });
  await expect(row).toHaveCount(1);

  // Taken out again, through the register's own confirmation.
  await row.getByRole('button', { name: 'Delete improvement row' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator(`input[value="${marker}"]`)).toHaveCount(0);
});

test('a workspace setting saved is still set after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/settings');

  const closeDay = page.getByLabel('Month close day');
  const original = await closeDay.inputValue();
  const changed = original === '7' ? '8' : '7';

  await closeDay.fill(changed);
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Month close day')).toHaveValue(changed);

  await page.getByLabel('Month close day').fill(original);
  await page.getByRole('button', { name: 'Save settings' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
});

test('a task added on the board is there after a reload, and gone once deleted', async ({ page }) => {
  await signIn(page);
  await page.goto('/tasks');

  const title = `Live check task ${Date.now()}`;
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByRole('dialog').getByLabel('Task title').fill(title);
  const created = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/tasks') && response.request().method() === 'POST',
  );
  await page.getByRole('dialog').getByRole('button', { name: 'Add task' }).click();
  const saved = await created;
  expect(saved.status()).toBe(201);
  const { data: task } = await saved.json();

  // By its own address: on a full board an undated task is not among the first cards of its column.
  await page.goto(`/tasks/${task.id}`);
  await expect(page.getByRole('heading', { name: title })).toBeVisible();

  // What is written under it is on the server too.
  const remark = `Remark on ${title}`;
  await page.getByRole('textbox', { name: 'Comment' }).fill(remark);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByTestId('task-comments')).toContainText(remark);
  await page.reload();
  await expect(page.getByTestId('task-comments')).toContainText(remark);

  // And taken back, as a manager takes back a task raised by mistake.
  const deleted = page.waitForResponse(
    (response) => new URL(response.url()).pathname.includes('/tasks/') && response.request().method() === 'DELETE',
  );
  await page.getByRole('button', { name: `Delete ${title}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  expect((await deleted).status()).toBe(200);

  await page.goto(`/tasks/${task.id}`);
  await expect(page.getByText('This task was deleted, or it is not yours to see.')).toBeVisible();
});

/** Headers for this test's own API calls, as the account it signed in with. */
const asOwner = (page: Page) => apiHeaders(page, email, password);

/** Deletes a record the test made, through the API it was made on. */
const removeThrough = async (page: Page, path: string) =>
  (await page.request.delete(`${apiUrl}${path}`, { headers: await asOwner(page) })).status();

test('a project added is still there after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/projects');

  const name = `Live check project ${Date.now()}`;
  await page.getByRole('button', { name: 'New project' }).click();
  await page.getByLabel('Project name').fill(name);
  const created = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/projects') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Add project' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { data } = await response.json();

  await page.reload();
  await expect(page.getByText(name)).toBeVisible();

  expect(await removeThrough(page, `/projects/${data.id}`)).toBe(200);
});

test('a department added is still there after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/departments');

  const name = `Live check department ${Date.now()}`;
  await page.getByRole('button', { name: 'New department' }).click();
  await page.getByLabel('Department name').fill(name);
  const created = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/departments') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Add department' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { data } = await response.json();

  await page.reload();
  await expect(page.getByText(name)).toBeVisible();

  expect(await removeThrough(page, `/departments/${data.id}`)).toBe(200);
});

test('a completed task is written up with its project, blocker and one clock entry after a reload', async ({ page }) => {
  await signIn(page);
  const api = apiUrl;
  const headers = await asOwner(page);
  const marker = Date.now();
  const projectResponse = await page.request.post(`${api}/projects`, {
    headers, data: { name: `Daily work project ${marker}` },
  });
  expect(projectResponse.status()).toBe(201);
  const { data: project } = await projectResponse.json();
  const taskResponse = await page.request.post(`${api}/tasks`, {
    headers, data: { title: `Completed daily work ${marker}`, projectId: project.id, status: 'done' },
  });
  expect(taskResponse.status()).toBe(201);
  const { data: task } = await taskResponse.json();
  await page.goto('/work-logs');
  await page.getByRole('button', { name: 'Add daily work log' }).click();

  const summary = `Live check write-up ${marker}`;
  await page.getByLabel('Task (optional)').selectOption(task.id);
  await expect(page.getByLabel('Project (optional)')).toHaveValue(project.id);
  await page.getByLabel('What did you finish?').fill(summary);
  await page.getByLabel('Hours').fill('1.5');
  await page.getByLabel('Blocker', { exact: true }).fill('Waiting for inspection');
  const created = page.waitForResponse(
    (response) => /\/work-logs(\/daily)?$/.test(new URL(response.url()).pathname) && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Add log' }).click();
  const saved = await created;
  expect(saved.status()).toBe(201);
  const { data } = await saved.json();
  expect(data.workLog).toMatchObject({ projectId: project.id, taskId: task.id, blockers: 'Waiting for inspection' });
  expect(data.timeEntry).toMatchObject({ projectId: project.id, taskId: task.id, workLogId: data.workLog.id });

  await page.reload();
  await expect(page.getByText(summary)).toBeVisible();
  const record = page.getByRole('article').filter({ hasText: summary });
  await expect(record.getByText(project.name, { exact: true })).toBeVisible();
  await expect(record.getByText(task.title, { exact: true })).toBeVisible();
  await expect(record.getByText('Blocker: Waiting for inspection', { exact: true })).toBeVisible();
  const entriesResponse = await page.request.get(`${api}/time-entries`, { headers });
  expect(entriesResponse.status()).toBe(200);
  const { data: entries } = await entriesResponse.json();
  const pairedEntries = entries.filter((entry: { workLogId?: string }) => entry.workLogId === data.workLog.id);
  expect(pairedEntries).toHaveLength(1);
  expect(Number(pairedEntries[0].hours)).toBe(1.5);
});

test('an expense submitted is still there after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/expenses');

  const title = `Live check expense ${Date.now()}`;
  await page.getByLabel('Expense title').fill(title);
  await page.getByLabel('Amount').fill('12500');
  const created = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/expenses') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  expect((await created).status()).toBe(201);

  await page.reload();
  await expect(page.getByText(title)).toBeVisible();
});

test('a daily goal added is still there after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/goals');

  const title = `Live check goal ${Date.now()}`;
  await page.getByLabel('Goal title').fill(title);
  const created = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/daily-goals') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Add goal' }).click();
  expect((await created).status()).toBe(201);

  await page.reload();
  await expect(page.getByText(title)).toBeVisible();
});

test('a session outlives the page through a cookie no script can read', async ({ page }) => {
  await signIn(page);

  // Nothing a script on the page could carry off: no token in either storage,
  // and the refresh token in a cookie that scripts cannot see.
  const storedKeys = await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)]);
  expect(storedKeys.filter((key) => /token/i.test(key))).toEqual([]);
  expect(await page.evaluate(() => document.cookie)).not.toContain('pp_refresh');
  const cookie = (await page.context().cookies()).find((item) => item.name === 'pp_refresh');
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/api/auth' });

  // A reload loses the access token, which lived in the page's memory; the
  // session comes back from the cookie.
  const refreshed = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/auth/refresh'));
  await page.reload();
  expect((await refreshed).ok()).toBe(true);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test('a month closed stays closed after a reload, and reopens', async ({ page }) => {
  await signIn(page);

  const now = new Date();
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const month = `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}`;
  await page.goto(`/reports?month=${month}`);

  // Whichever way it stands, bring it to open first - once the report is in.
  await expect(page.getByRole('button', { name: /^(Close|Reopen) month$/ })).toBeVisible();
  // Reopening asks why, and the reason is kept with the copy that was closed.
  const reopenWith = async (reason: string) => {
    await page.getByRole('button', { name: 'Reopen month' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Why does it need to change?').fill(reason);
    await dialog.getByRole('button', { name: 'Reopen month' }).click();
    await expect(page.getByRole('button', { name: 'Close month' })).toBeVisible();
  };
  if (await page.getByRole('button', { name: 'Reopen month' }).isVisible()) await reopenWith('Opened by the browser test');

  await page.getByRole('button', { name: 'Close month' }).click();
  await expect(page.getByText(/^Closed on /)).toBeVisible();

  await page.reload();
  await expect(page.getByText(/^Closed on /)).toBeVisible();

  const reason = `Late entries ${Date.now()}`;
  await reopenWith(reason);
  await page.reload();
  await expect(page.getByTestId('month-history')).toContainText(reason);
});

test('a questionnaire template built is still there after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/questionnaires');

  const title = `Live check checklist ${Date.now()}`;
  await page.getByLabel('Template title').fill(title);
  await page.getByLabel('Question 1', { exact: true }).fill('Is the aisle clear?');
  const created = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/assessment-templates') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Create template' }).click();
  expect((await created).status()).toBe(201);

  await page.reload();
  await expect(page.getByText(title)).toBeVisible();
});

test('an invitation sent is open after a reload, and revoked', async ({ page }) => {
  await signIn(page);
  await page.goto('/users');

  const address = `live-check-${Date.now()}@example.com`;
  await page.getByRole('button', { name: 'Invite somebody' }).click();
  await page.getByRole('dialog').getByLabel('Email').fill(address);
  const created = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/auth/invitations') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Send invitation' }).click();
  expect((await created).status()).toBe(201);

  await page.reload();
  const row = page.locator('li, tr', { hasText: address }).first();
  await expect(row).toBeVisible();

  const revoked = page.waitForResponse(
    (response) => new URL(response.url()).pathname.includes('/auth/invitations/') && response.request().method() === 'DELETE',
  );
  await row.getByRole('button', { name: 'Revoke' }).click();
  const dialog = page.getByRole('dialog');
  if (await dialog.isVisible().catch(() => false)) await dialog.getByRole('button', { name: 'Revoke' }).click();
  expect((await revoked).status()).toBe(200);

  await page.reload();
  await expect(page.getByText(address)).toHaveCount(0);
});

test('a red tag raised on a zone page is still there after a reload', async ({ page }) => {
  await signIn(page);
  await page.goto('/dashboard');

  // The first zone of the first plan, as a QR code on its label would open it.
  const { planId, zoneId } = await firstZone(page, await asOwner(page));
  await page.goto(`/zone/${planId}/${zoneId}`);

  const title = `Live check tag ${Date.now()}`;
  await page.getByRole('button', { name: 'Red-tag something here' }).click();
  await page.getByLabel('What is it?').fill(title);
  const raised = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/red-tags') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Raise the tag' }).click();
  expect((await raised).status()).toBe(201);

  await page.reload();
  await expect(page.getByText(title)).toBeVisible();

  // Taken off the plan again, with the plan's own save.
  const headers = await asOwner(page);
  const plan = (await (await page.request.get(`${apiUrl}/five-s-layouts`, { headers })).json()).data.find(
    (item: { id: string }) => item.id === planId,
  );
  const zones = plan.zones.map((zone: { id: string; redTags?: Array<{ title: string }> }) =>
    zone.id === zoneId ? { ...zone, redTags: (zone.redTags ?? []).filter((tag) => tag.title !== title) } : zone,
  );
  const saved = await page.request.patch(`${apiUrl}/five-s-layouts/${planId}`, {
    headers,
    data: { name: plan.name, site: plan.site, scale: plan.scale, zones, objects: plan.objects, baseUpdatedAt: plan.updatedAt },
  });
  expect(saved.status()).toBe(200);
});

test('an idea put in and taken up is still taken up after a reload, with its task', async ({ page }) => {
  // Nobody takes up their own idea (the server refuses it as SELF_REVIEW and
  // the page offers no button), so the seed's operator puts it in and the
  // owner, signed in here, takes it up - as a team uses it.
  const title = `Live check idea ${Date.now()}`;
  const operator = await apiHeaders(page, process.env.E2E_OPERATOR_EMAIL || 'operator@example.com', password);
  const created = await page.request.post(`${apiUrl}/ideas`, { headers: operator, data: { title, area: 'Live check' } });
  expect(created.status()).toBe(201);

  await signIn(page);
  await page.goto('/ideas');

  const card = page.getByTestId('idea').filter({ hasText: title });
  await card.getByRole('button', { name: 'Take it up' }).click();
  const reviewed = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/review') && response.request().method() === 'PATCH',
  );
  await card.getByRole('button', { name: 'Take it up and give out the work' }).click();
  expect((await reviewed).status()).toBe(200);

  await page.reload();
  const again = page.getByTestId('idea').filter({ hasText: title });
  await expect(again.getByText('Taken up', { exact: true })).toBeVisible();
  await expect(again.getByRole('link', { name: 'See the task' })).toBeVisible();
});

test('a week written up is still there after a reload, and in the team’s week', async ({ page }) => {
  await signIn(page);
  await page.goto('/weekly');

  const problem = `Live check problem ${Date.now()}`;
  await page.getByLabel('In the way').fill(problem);
  const saved = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/checkins/mine') && response.request().method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Save my week' }).click();
  expect((await saved).status()).toBe(200);

  await page.reload();
  await expect(page.getByLabel('In the way')).toHaveValue(problem);
  await expect(page.getByTestId('team-problems')).toContainText(problem);
});

test('a gemba walk recorded is there after a reload, with its follow-up on the task board', async ({ page }) => {
  await signIn(page);
  await page.goto('/gemba');

  const followUp = `Live check follow-up ${Date.now()}`;
  await page.getByLabel('What I saw').fill('Live check observation');
  await page.getByLabel('Follow-up 1', { exact: true }).fill(followUp);
  const recorded = page.waitForResponse(
    (response) => new URL(response.url()).pathname.endsWith('/gemba') && response.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'Record the walk' }).click();
  expect((await recorded).status()).toBe(201);

  await page.reload();
  await expect(page.getByTestId('gemba-walks')).toContainText(followUp);

  // The follow-up is a task, one press away.
  await page.getByTestId('gemba-walks').getByRole('listitem').filter({ hasText: followUp }).last().getByRole('link').click();
  await expect(page.getByRole('heading', { name: followUp })).toBeVisible();
});
