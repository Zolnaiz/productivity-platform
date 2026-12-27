import { expect, test } from '@playwright/test';

/**
 * The paths a real defect would take down, in a real browser.
 *
 * Every serious fault found in this application over the last month was found
 * by opening it, not by a unit test: walls that were never sent to the server,
 * pointer coordinates that ignored the canvas's letterboxing, a plan drawn in
 * white on a dark page, a translation call printed as its own source code.
 * jsdom cannot see any of those — it has no layout, so a click always lands
 * where the maths says it does.
 *
 * Demo mode, so this needs no server and no database: the fixtures live in the
 * browser. What it exercises is the application shell, the router, the canvas
 * and the theme, which is where those faults were.
 *
 * Nothing here matches translated text. The suite that was here before did,
 * and stopped running the day the interface defaulted to Mongolian — a test
 * nobody notices has stopped is worse than no test.
 */

const signIn = async (page: import('@playwright/test').Page) => {
  await page.goto('/login');
  await page.getByTestId('demo-sign-in').click();
  await expect(page).toHaveURL(/\/dashboard$/);
};

test('somebody can sign in and reach the floor plan', async ({ page }) => {
  await signIn(page);

  await page.goto('/fives?view=map');

  // The canvas is the page: if it is not here, nothing else on it matters.
  await expect(page.locator('svg[aria-label="5S floor plan"]')).toBeVisible();
});

test('the plan can be drawn on', async ({ page }) => {
  await signIn(page);
  await page.goto('/fives?view=map');

  const canvas = page.locator('svg[aria-label="5S floor plan"]');
  await expect(canvas).toBeVisible();
  // Wall segments, by the one attribute only they carry: a drawn wall's
  // thickness is not the demo's, so counting a particular width would be
  // counting the fixtures rather than the drawing.
  const walls = canvas.locator('line[stroke-linecap="butt"]');
  const wallsBefore = await walls.count();

  // Two clicks with the wall tool in hand: one to start, one to finish. This
  // is the gesture that broke when the pointer maths ignored the SVG's
  // letterboxing, and the only way to see it is to click at a real position
  // in a laid-out page.
  await page.getByTestId('tool-wall').click();
  // Into view first, as a person would: a click below the edge of the window lands on nothing.
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('the canvas has no box to click in');

  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.4);
  await page.mouse.click(box.x + box.width * 0.7, box.y + box.height * 0.4);

  await expect.poll(() => walls.count()).toBeGreaterThan(wallsBefore);
});

test('the plan is not a white slab at night', async ({ page }) => {
  await signIn(page);
  await page.goto('/fives?view=map');

  const paper = page.locator('svg[aria-label="5S floor plan"] rect[data-canvas-background]').first();
  await expect(paper).toHaveAttribute('fill', '#ffffff');

  // The theme is in the account menu, found by what it controls: its label is
  // translated and carries the person's name.
  await page.locator('[aria-controls="account-menu"]').click();
  await page.getByRole('radio', { name: /dark|бараан/i }).click();

  await expect(paper).not.toHaveAttribute('fill', '#ffffff');
});

test('the monthly report opens and is compiled per person', async ({ page }) => {
  await signIn(page);

  await page.goto('/reports');

  // One row per member of the demo workspace, whether or not they recorded
  // anything — the case that says the report is built from the staff list and
  // not only from the records.
  await expect(page.locator('table tbody tr')).not.toHaveCount(0);
  // What a manager reads first stands above every table: the figures, and what they point at.
  await expect(page.getByTestId('month-figures').getByRole('listitem')).toHaveCount(5);
  await expect(page.getByTestId('month-watch').getByRole('link').first()).toBeVisible();
});

test('a zone label opens the area it names', async ({ page }) => {
  await signIn(page);
  await page.goto('/fives?view=map');
  await expect(page.locator('svg[aria-label="5S floor plan"]')).toBeVisible();

  const target = await page.evaluate(() => {
    const [plan] = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
    return { planId: plan.id as string, zoneId: plan.zones?.[0]?.id as string };
  });

  await page.goto(`/zone/${target.planId}/${target.zoneId}`);

  await expect(page.locator('h1')).toContainText('A01');
});

test('a red tag can be raised from the label, one-handed', async ({ page }) => {
  // The step that turns the zone page from a notice board into a tool: the
  // person who finds the clutter is usually the person working next to it.
  await signIn(page);
  await page.goto('/fives?view=map');
  await expect(page.locator('svg[aria-label="5S floor plan"]')).toBeVisible();

  const target = await page.evaluate(() => {
    const [plan] = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
    return { planId: plan.id as string, zoneId: plan.zones?.[0]?.id as string };
  });

  await page.goto(`/zone/${target.planId}/${target.zoneId}`);
  await page.getByTestId('zone-red-tag').click();

  const form = page.locator('form');
  await form.locator('input').first().fill('Pallet left in the aisle');
  await form.locator('button[type="submit"]').click();

  await expect(page.getByText('Pallet left in the aisle')).toBeVisible();
});

test('cleaning can be recorded from the label, and the stored date is shown', async ({ page }) => {
  // The other half of what the person standing there is for. The date on
  // screen has to be the one that was stored, not the one this machine
  // happens to think it is.
  await signIn(page);
  await page.goto('/fives?view=map');
  await expect(page.locator('svg[aria-label="5S floor plan"]')).toBeVisible();

  const target = await page.evaluate(() => {
    const [plan] = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
    return { planId: plan.id as string, zoneId: plan.zones?.[0]?.id as string };
  });

  await page.goto(`/zone/${target.planId}/${target.zoneId}`);
  await page.getByTestId('zone-cleaned').click();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const [plan] = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
        return plan.zones?.[0]?.lastCleanedAt as string;
      }),
    )
    .toMatch(/^\d{4}-\d{2}-\d{2}$/);

  const stored = await page.evaluate(() => {
    const [plan] = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
    return plan.zones?.[0]?.lastCleanedAt as string;
  });
  await expect(page.getByText(stored)).toBeVisible();
});

test('a checklist can be walked from the label, and a failing area raises work', async ({ page }) => {
  // The whole 5S loop in one gesture: a check walked in the area repaints the
  // map and raises the work it calls for. Both used to happen only for an
  // audit typed up afterwards at a desk.
  await signIn(page);
  await page.goto('/fives?view=map');
  await expect(page.locator('svg[aria-label="5S floor plan"]')).toBeVisible();

  const target = await page.evaluate(() => {
    const [plan] = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
    return { planId: plan.id as string, zoneId: plan.zones?.[0]?.id as string };
  });

  await page.goto(`/zone/${target.planId}/${target.zoneId}`);
  await page.getByTestId('zone-audit').click();

  // The lowest answer to every question, which is the case that has to lead
  // somewhere rather than the case that passes.
  const rows = page.locator('form ol li');
  // The questions are loaded after the form opens; counted before that, there are none to answer.
  await expect(rows.first()).toBeVisible();
  const count = await rows.count();
  for (let index = 0; index < count; index += 1) {
    await rows.nth(index).getByRole('button', { name: '0', exact: true }).click();
  }

  await page.getByTestId('zone-audit-submit').click();

  await expect
    .poll(() =>
      page.evaluate(() => {
        const [plan] = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
        return plan.zones?.[0]?.lastAuditScore as number;
      }),
    )
    .toBe(0);

  const followUps = await page.evaluate(() => {
    const tasks = JSON.parse(localStorage.getItem('productivity-demo-tasks') || '[]');
    return tasks.filter((task: { sourceType?: string }) => task.sourceType === 'audit_run').length;
  });
  expect(followUps).toBeGreaterThan(0);

  // And the photograph, which is what turns the score from an opinion into
  // something a manager can look at. The slot appears only once the check
  // exists for it to belong to.
  await page.locator('input[type="file"]').first().setInputFiles({
    name: 'aisle.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
      'base64',
    ),
  });

  await expect(page.getByText('aisle.png')).toBeVisible();
});

test('a department counts its people and its areas', async ({ page }) => {
  // Both numbers used to be typed in by hand. They are now counted from the
  // staff list and from every floor of the plan, which is the only reason the
  // page is worth reading.
  await signIn(page);
  await page.goto('/fives?view=map');
  await expect(page.locator('svg[aria-label="5S floor plan"]')).toBeVisible();

  await page.goto('/departments');

  // The demo workspace's own department name, so this does not depend on the
  // interface language.
  const card = page.locator('h2', { hasText: 'Operations' }).locator('xpath=../..');
  await expect(card).toBeVisible();

  // Two people and two areas in the demo, both counted rather than stored.
  await expect.poll(async () => (await card.innerText()).match(/[1-9]/g)?.length ?? 0).toBeGreaterThan(1);
});

test('the editor moves between the buildings an organization has', async ({ page }) => {
  // A plan per floor and a site per building are only worth having if a person
  // can get to the second one. The demo held a single plan until now, so this
  // path had never been opened in a browser at all.
  await signIn(page);
  await page.goto('/fives?view=map');
  await expect(page.locator('svg[aria-label="5S floor plan"]')).toBeVisible();

  const chooser = page.locator('select').filter({ hasText: 'Warehouse' }).first();
  await expect(chooser).toBeVisible();

  const buildings = await page.evaluate(() => {
    const plans = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
    return {
      secondId: plans[1]?.id as string,
      firstZone: plans[0]?.zones?.[0]?.name as string,
      secondZone: plans[1]?.zones?.[0]?.name as string,
    };
  });

  const canvas = page.locator('svg[aria-label="5S floor plan"]');
  await expect(canvas).toContainText(buildings.firstZone);

  await chooser.selectOption(buildings.secondId);

  // The areas on screen are the second building's, and the first building's
  // are gone: an editor that moves between plans and keeps drawing the old
  // one is worse than one that does not move.
  await expect(canvas).toContainText(buildings.secondZone);
  await expect(canvas).not.toContainText(buildings.firstZone);
});

test('a walk can be drawn on the plan and comes back in metres', async ({ page }) => {
  // A spaghetti diagram answers what nobody can answer from memory: how far
  // somebody walks to do a job. It is geometry against a laid-out canvas, so
  // jsdom cannot see it at all — a click there lands wherever the maths says.
  await signIn(page);
  await page.goto('/fives?view=map');

  const canvas = page.locator('svg[aria-label="5S floor plan"]');
  await expect(canvas).toBeVisible();

  await page.getByTestId('tool-route').click();
  // Scrolled into view first: the canvas is taller than the viewport, and a
  // click below the fold reaches nothing at all — which is exactly how this
  // check passed vacuously the first time it was written.
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error('the canvas has no box to click in');

  // Low on the canvas, where the demo's areas are not: a click that lands on
  // a zone is that zone's to handle.
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.85);
  await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.85);
  await page.mouse.dblclick(box.x + box.width * 0.8, box.y + box.height * 0.6);

  // The register says how long it is, in metres, and the plan keeps it.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const [plan] = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
        return plan?.routes?.[0]?.points?.length ?? 0;
      }),
    )
    .toBeGreaterThan(1);

  // And the register says how long it is. The route's own name comes from the
  // stored plan rather than from a translation, so this does not depend on
  // which language the interface is in.
  const name = await page.evaluate(() => {
    const [plan] = JSON.parse(localStorage.getItem('productivity-demo-5s-layouts') || '[]');
    return plan?.routes?.[0]?.name as string;
  });

  // The plan itself carries the label — the route's name and its length in
  // metres — which is the whole point of drawing one.
  await expect(canvas).toContainText(name);
  await expect(canvas).toContainText(/[0-9]/);
});

test('a month that has ended can be closed, and stays closed after a reload', async ({ page }) => {
  // The point of closing is that the figures stop moving. A close that did
  // not survive a reload would be a button that only looked like it worked.
  await signIn(page);
  await page.goto('/reports');

  const status = page.getByTestId('month-close-status');
  await expect(status).toHaveAttribute('data-closed', 'false');

  // Last month has always ended, whenever this runs.
  const now = new Date();
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  await page.locator('input[type="month"]').fill(last);
  await status.getByRole('button').click();
  await expect(status).toHaveAttribute('data-closed', 'true');

  await page.reload();
  await page.locator('input[type="month"]').fill(last);
  await expect(page.getByTestId('month-close-status')).toHaveAttribute('data-closed', 'true');
});

test('the progress board, the plan and the half-year all open on real figures', async ({ page }) => {
  await signIn(page);

  await page.goto('/progress');
  await expect(page.getByTestId('project-row').first()).toBeVisible();
  await expect(page.getByTestId('board-updated')).toBeVisible();

  await page.goto('/plan');
  await expect(page.getByTestId('plan-planned')).toBeVisible();

  await page.goto('/reports/period');
  await expect(page.getByTestId('period-month-row').first()).toBeVisible();
  await expect(page.getByTestId('period-close-status')).toBeVisible();
});

test('on a phone, the menu gets out of the way of the page chosen from it', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page);

  const drawer = page.getByRole('dialog');
  await page.getByRole('banner').getByRole('button').first().click();
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();

  await page.getByRole('banner').getByRole('button').first().click();
  await drawer.locator('a[href="/tasks"]').click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(drawer).toBeHidden();
});

test('a task has an address of its own, and what is done there is kept', async ({ page }) => {
  await signIn(page);
  await page.goto('/tasks');
  await page.getByTestId('column-in_progress').getByTestId('task-card').first().getByRole('link').click();
  await expect(page).toHaveURL(/\/tasks\/[\w-]+$/);

  // Beside the board, not over it: the columns can still be read and pressed.
  const panel = page.getByTestId('task-panel');
  await expect(panel).toBeVisible();
  const remark = `Remark ${Date.now()}`;
  await panel.getByTestId('task-comments').getByRole('textbox').fill(remark);
  await page.keyboard.press('Enter');
  await expect(panel.getByTestId('task-comments')).toContainText(remark);
  const waiting = await page.getByTestId('column-review').getByTestId('task-card').count();
  await panel.getByTestId('task-details').getByRole('combobox').first().selectOption('review');
  await expect(page.getByTestId('column-review').getByTestId('task-card')).toHaveCount(waiting + 1);

  await page.reload();
  await expect(panel.getByTestId('task-comments')).toContainText(remark);
  await expect(page.getByTestId('column-review').getByTestId('task-card')).toHaveCount(waiting + 1);

  await panel.getByTestId('task-comments').getByRole('textbox').press('Escape');
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/\/tasks$/);
});

test('the worst area stands first, is checked from its card, and leads to the fix the check raised', async ({ page }) => {
  await signIn(page);
  await page.goto('/fives');
  const worst = page.getByTestId('area-card').first();
  await expect(worst).toContainText('A03 · Storage');

  // The button opens the questions themselves, not a page with one more button.
  await worst.getByTestId('area-check').click();
  const questions = page.locator('form ol li');
  await expect(questions.first()).toBeVisible();
  for (let index = 0; index < (await questions.count()); index += 1) {
    await questions.nth(index).getByRole('button', { name: '0', exact: true }).click();
  }
  await page.getByTestId('zone-audit-submit').click();
  await expect(page.getByTestId('zone-audit')).toBeVisible();

  await page.goto('/fives?show=below');
  await expect(worst).toContainText('0%');
  await worst.getByTestId('area-fix').click();
  await expect(page).toHaveURL(/\/tasks\/[\w-]+$/);
  await expect(page.getByTestId('task-panel')).toContainText('Storage');
});

test('an area is found by the code on its label where the browser cannot read the QR', async ({ page }) => {
  await signIn(page);
  await page.goto('/fives');
  await page.getByTestId('scan-area').click();
  await page.getByRole('dialog').getByRole('textbox').fill('b02');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/zone\/default-5s-warehouse-plan\/zone-w2$/);
});

test('the wall screen settles a task and keeps what stands in the way', async ({ page }) => {
  await signIn(page);
  await page.goto('/huddle');
  await page.getByTestId('huddle').locator('a[href="/huddle/wall"]').click();
  await expect(page).toHaveURL(/\/huddle\/wall$/);

  // A new day set in front of everybody: the task is no longer late.
  const decisions = page.getByTestId('wall-decisions');
  await expect(decisions.getByRole('listitem')).not.toHaveCount(0);
  const before = await decisions.getByRole('listitem').count();
  await decisions.getByRole('button').first().click();
  await decisions.locator('button[type="submit"]').click();
  await expect(decisions.getByRole('listitem')).toHaveCount(before - 1);
  await expect(decisions.getByRole('status')).not.toBeEmpty();

  const blockers = page.getByTestId('wall-blockers');
  await blockers.getByRole('button').last().click();
  await blockers.getByRole('combobox').last().fill('B-7');
  await blockers.locator('button[type="submit"]').click();
  await expect(blockers.getByRole('button', { name: 'B-7' })).toBeVisible();
  await page.reload();
  await blockers.getByRole('button', { name: 'B-7' }).click();
  await expect(blockers.getByRole('button', { name: 'B-7' })).toHaveCount(0);
});
