import { expect, Page, test } from '@playwright/test';
import { everyMenuPage } from './support/menu';
import { apiHeaders, apiUrl, signIn } from './support/session';

/**
 * The application as each kind of account sees it, against the real server.
 *
 * Every page in that person's menu, and every page of the site by its address (a bookmark, a link in a message),
 * must open or lead somewhere that does: no error on screen, no text key or bare id in place of words, no script
 * error, and no request refused beyond those the pages are written to do without (REFUSALS_HANDLED).
 *
 * Runs only with E2E_LIVE_API=true, like the live suite. The accounts are made for the run, through invitations, as
 * an owner would. The operator of the whole site (super_admin) nobody can invite, so that role is walked only when
 * E2E_SUPER_EMAIL names one.
 */
test.skip(process.env.E2E_LIVE_API !== 'true', 'needs the API and the seed; set E2E_LIVE_API=true');

const password = process.env.E2E_PASSWORD || 'Password123';
const ownerEmail = process.env.E2E_EMAIL || 'owner@example.com';

/** The addresses in App.tsx that name no record. */
const ADDRESSES = [
  '/dashboard', '/projects', '/organization', '/requests', '/skills', '/performance', '/development', '/pay',
  '/hr-analytics', '/tasks', '/progress', '/plan', '/calendar', '/work-logs', '/fives', '/audit-templates',
  '/notifications', '/reports', '/reports/period', '/monitoring', '/notes', '/goals', '/pomodoro', '/badges', '/users',
  '/departments', '/profile', '/account', '/help', '/feedback', '/usability', '/organizations', '/settings', '/audit',
  '/admin', '/assessments', '/responses', '/ideas', '/weekly', '/huddle', '/huddle/wall', '/audit-insights', '/history',
  '/gemba', '/setup', '/analytics', '/expenses',
];

/**
 * Lists some pages ask for and go on without when the role may not read them (services/ifAllowed.ts, the staff list's
 * fallback to the people directory). Any other refusal is a page asking for what it should not.
 */
const REFUSALS_HANDLED: Record<string, string[]> = {
  viewer: ['users', 'expenses', 'requests', 'time-entries', 'work-logs', 'daily-goals'],
  user: ['users'],
};

/** Pages that show an id on purpose: the workspace's number, and which record a trail entry touched. */
const SHOWS_IDS = ['/organizations', '/audit'];

const invite = async (page: Page, role: string) => {
  const email = `${role}-${Date.now()}@example.com`;
  const headers = await apiHeaders(page, ownerEmail, password);
  const invited = await page.request.post(`${apiUrl}/auth/invitations`, { headers, data: { email, role } });
  expect(invited.status(), await invited.text()).toBe(201);
  const { token } = (await invited.json()).data;
  const joined = await page.request.post(`${apiUrl}/auth/invitations/token/${token}/accept`, {
    data: { firstName: 'Test', lastName: role, password },
  });
  expect(joined.ok(), await joined.text()).toBe(true);
  return email;
};

/** What is wrong with the page on screen, if anything. */
const wrongWith = async (page: Page, address: string) => {
  const text = await page.locator('body').innerText();
  return (
    text.match(/.{0,60}(Something went wrong|could not|couldn’t|failed to|not have access|not allowed).{0,60}/i) ??
    (SHOWS_IDS.includes(address) ? '' : text).match(/.{0,30}[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}.{0,30}/i) ??
    text.match(/.{0,30}\b(undefined|NaN|Invalid Date|\[object Object\])\b.{0,30}/) ??
    text.match(/(?:^|\s)[a-z][A-Za-z]+\.[a-z][A-Za-z]+(?:\.[A-Za-z]+)+(?=\s|$)/)
  )?.[0].replace(/\n/g, ' ');
};

const walk = async (page: Page, email: string, role: string) => {
  const problems: string[] = [];
  let at = '';
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    const handled =
      response.status() === 403 && (REFUSALS_HANDLED[role] ?? []).some((list) => path === `/api/${list}`);
    if (path.startsWith('/api/') && response.status() >= 400 && !handled) {
      problems.push(`${at}: ${response.status()} ${response.request().method()} ${path}`);
    }
  });
  page.on('pageerror', (error) => problems.push(`${at}: ${error.name}: ${error.message}`));

  await signIn(page, email, password);

  at = 'menu';
  const menu = await everyMenuPage(page);
  for (const address of new Set([...menu, ...ADDRESSES])) {
    at = address;
    await page.goto(address);
    await page.waitForLoadState('networkidle');
    const wrong = await wrongWith(page, address);
    if (wrong) problems.push(`${address}: "${wrong.trim()}"`);
    // A menu that offers a page which sends its reader back is a dead end.
    if (menu.includes(address) && address !== '/dashboard' && new URL(page.url()).pathname === '/dashboard') {
      problems.push(`${address}: in the menu, but sends them to the dashboard`);
    }
  }
  return [...new Set(problems)];
};

for (const role of ['viewer', 'user', 'manager', 'admin', 'organization_admin', 'super_admin']) {
  test(`every page works for ${role}`, async ({ page }) => {
    test.setTimeout(420_000);
    const superAdmin = process.env.E2E_SUPER_EMAIL;
    test.skip(role === 'super_admin' && !superAdmin, 'set E2E_SUPER_EMAIL to walk the site as its operator');
    const email = role === 'organization_admin' ? ownerEmail : role === 'super_admin' ? superAdmin! : await invite(page, role);
    expect(await walk(page, email, role)).toEqual([]);
  });
}
