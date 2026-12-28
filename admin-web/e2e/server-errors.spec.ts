import { expect, test } from '@playwright/test';
import { signIn } from './support/session';

/**
 * What each page says when the server answers its lists with an error.
 *
 * "No records yet" is a statement about the organization; shown because a request failed, it is a false one, and a
 * spinner that never stops says nothing at all. So with every list refused by a broken server, each page that reads
 * data has to say that it could not, in words marked for a screen reader too: its own, or the notice the layout shows
 * above every page (NotReadNotice). Nor may the failure surface as an unhandled error.
 *
 * Against a built site and the real API (E2E_LIVE_API=true): signing in works, everything after it fails.
 */
test.skip(process.env.E2E_LIVE_API !== 'true', 'needs the API and the seed; set E2E_LIVE_API=true');

const PAGES = [
  '/dashboard', '/projects', '/organization', '/requests', '/skills', '/performance', '/development', '/pay',
  '/hr-analytics', '/tasks', '/progress', '/plan', '/calendar', '/work-logs', '/fives', '/fives?view=map', '/audit-templates',
  '/notifications', '/reports', '/reports/period', '/monitoring', '/notes', '/goals', '/pomodoro', '/badges', '/users',
  '/departments', '/profile', '/account', '/feedback', '/usability', '/organizations', '/settings', '/audit', '/admin',
  '/assessments', '/responses', '/ideas', '/weekly', '/huddle', '/audit-insights', '/history', '/gemba', '/setup',
  '/analytics', '/expenses',
];

test('no page passes a failed request off as an empty list or a page still loading', async ({ page }) => {
  test.setTimeout(420_000);
  await signIn(page, process.env.E2E_EMAIL || 'owner@example.com', process.env.E2E_PASSWORD || 'Password123');

  let failed = 0;
  await page.route(
    (url) => url.pathname.startsWith('/api/') && !/^\/api\/(auth|version|health)/.test(url.pathname),
    (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      failed += 1;
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': new URL(page.url()).origin, 'access-control-allow-credentials': 'true' },
        body: JSON.stringify({ success: false, statusCode: 500, errorCode: 'INTERNAL_ERROR' }),
      });
    },
  );

  const problems: string[] = [];
  let at = '';
  page.on('pageerror', (error) => problems.push(`${at}: ${error.name}: ${error.message}`));
  for (const address of PAGES) {
    at = address;
    failed = 0;
    await page.goto(address);
    await page.waitForLoadState('networkidle');
    if (!failed) continue;
    const main = page.locator('main');
    const notice = page.getByRole('status').filter({ hasText: 'did not come from the server' });
    if (!(await main.getByRole('alert').count()) && !(await notice.count())) problems.push(`${address}: says nothing`);
    if (/^\s*Loading/m.test(await main.innerText())) problems.push(`${address}: still loading`);
  }
  expect(problems).toEqual([]);
});
