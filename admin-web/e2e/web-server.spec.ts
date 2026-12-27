import { expect, test } from '@playwright/test';
import { everyMenuPage } from './support/menu';

/**
 * The built app as nginx.conf serves it: what the browser is told to keep, and that no page asks for something the
 * security policy refuses. The dev server sends no policy, so there these are skipped. To run them, from admin-web:
 *
 *   docker build --build-arg VITE_API_URL=/api --build-arg VITE_ENABLE_DEMO_MODE=true -t pp-web .
 *   docker run -d --rm --name pp-web -p 127.0.0.1:3311:3001 pp-web
 *   E2E_WEB_PORT=3311 npx playwright test web-server
 */
test.beforeEach(async ({ request }) => {
  const { 'content-security-policy': policy } = (await request.get('/')).headers();
  test.skip(!policy, 'not served by nginx');
});

test('files named by their contents are kept, the page that names them is not', async ({ request }) => {
  const page = await request.get('/dashboard');
  expect(page.headers()['cache-control']).toBe('no-cache');

  const script = /src="(\/assets\/[^"]+\.js)"/.exec(await page.text())?.[1] ?? '';
  const file = await request.get(script);
  expect(file.headers()['cache-control']).toContain('immutable');
  expect(file.headers()['content-encoding']).toBe('gzip');
  expect(file.headers()['x-content-type-options']).toBe('nosniff');

  const gone = await request.get('/assets/of-another-build.js');
  expect(gone.status()).toBe(404);
  expect(gone.headers()['cache-control']).toBeUndefined();
});

test('no page is refused anything by the security policy', async ({ page }) => {
  test.setTimeout(180_000);
  const refused: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy/i.test(message.text())) refused.push(`${new URL(page.url()).pathname}: ${message.text().slice(0, 200)}`);
  });
  await page.goto('/login');
  await page.getByTestId('demo-sign-in').click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const pages = [...(await everyMenuPage(page)), '/fives?view=map', '/tasks/t2', '/huddle/wall'];
  expect(pages.length).toBeGreaterThan(15);
  for (const path of pages) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  expect(refused).toEqual([]);

  // And it is in force: a script written into the page does not run.
  await page.evaluate(() => {
    const script = document.createElement('script');
    script.textContent = 'window.injected = true';
    document.body.append(script);
  });
  expect(await page.evaluate(() => 'injected' in window)).toBe(false);
});

test('a tab from before a deploy loads the new build instead of failing', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('demo-sign-in').click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.waitForLoadState('networkidle');

  // The help page's file is gone until the site is loaded again, as after a deploy.
  let reloaded = false;
  page.on('load', () => { reloaded = true; });
  await page.route('**/assets/HelpPage-*.js', (route) => (reloaded ? route.continue() : route.fulfill({ status: 404 })));
  await page.getByRole('banner').locator('a[href="/help"]').click();
  await expect.poll(() => reloaded).toBe(true);
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.getByRole('navigation').first()).toBeVisible();
  await expect(page.getByText('Failed to fetch dynamically imported module')).toHaveCount(0);
});
