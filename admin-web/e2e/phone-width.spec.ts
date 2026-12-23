import { expect, test } from '@playwright/test';
import { sections } from '../src/components/layout/navigation';

/**
 * No page may be wider than a phone.
 *
 * A grid with columns only from `md:` up has one column of `auto` width below it, and one long word or button row
 * then pushes the whole page sideways: the home page was 420 px wide on a 390 px phone, the tasks page 477.
 * jsdom has no layout, so only a real browser can see it.
 */
const PHONE = { width: 390, height: 844 };

test.use({ viewport: PHONE });
test.setTimeout(180_000);

test('no page scrolls sideways on a phone', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('demo-sign-in').click();
  await expect(page).toHaveURL(/\/dashboard$/);

  const wide: string[] = [];
  for (const path of sections.flatMap((section) => section.pages.map((entry) => entry.path))) {
    await page.goto(path);
    await expect(page.locator('main h1, main h2').first()).toBeVisible();
    // The heading comes before the lists under it, and it is the lists that are wide.
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(400);
    const width = await page.evaluate(() => document.documentElement.scrollWidth);
    if (width > PHONE.width) wide.push(`${path} ${width}`);
  }

  expect(wide).toEqual([]);
});

test('touching a bar with a long name does not widen the page', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('demo-sign-in').click();
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.goto('/projects');
  await expect(page.locator('main h1, main h2').first()).toBeVisible();
  await page.evaluate(() => {
    const projects = JSON.parse(localStorage.getItem('productivity-demo-projects') || '[]');
    if (!projects.length) throw new Error('the demo workspace holds no projects');
    projects[0].name = 'Хөдөлмөр хамгааллын зааварчилгаа шинэчлэх төсөл';
    localStorage.setItem('productivity-demo-projects', JSON.stringify(projects));
  });
  await page.goto('/analytics');

  // The tooltip kept the name on one line, and the page became as wide as the name.
  const bar = page.locator('.recharts-bar-rectangle').first();
  await bar.hover();
  const tooltip = page.locator('.recharts-default-tooltip').first();
  await expect(tooltip).toContainText('Хөдөлмөр хамгааллын зааварчилгаа шинэчлэх төсөл');

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(PHONE.width);
});
