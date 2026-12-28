import { expect, test, type APIResponse, type Page } from '@playwright/test';

/** The API the live tests run against. */
export const apiUrl = process.env.E2E_API_URL || 'http://localhost:3000/api';

/**
 * Asks again while the server refuses one more sign-in for this minute. It takes ten a minute for one account, and a
 * run signs the same few test people in far more often than a person would.
 */
const whenAllowed = async <T extends { status: () => number }>(attempt: () => Promise<T>): Promise<T> => {
  let answer = await attempt();
  for (let waits = 0; answer.status() === 429 && waits < 18; waits += 1) {
    test.info().setTimeout(test.info().timeout + 10_000);
    await new Promise((resolve) => setTimeout(resolve, 10_000));
    answer = await attempt();
  }
  return answer;
};

/**
 * Signs in on the sign-in page and waits for the home page. In English, chosen rather than assumed: the labels the
 * tests look for are the English ones, and the workspace's own language may be Mongolian.
 */
export const signIn = async (page: Page, email: string, password: string) => {
  await page.addInitScript(() => localStorage.setItem('app-language', 'en'));
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await whenAllowed(async () => {
    const answered = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/auth/login'));
    await page.locator('input[type="password"]').press('Enter');
    return answered;
  });
  await expect(page).toHaveURL(/\/dashboard$/);
};

/**
 * Headers for the calls a test makes to the API itself: to find a record to
 * open, or to clean up one it made.
 *
 * The page keeps its access token in memory, where no script can read it - and
 * so no test either. The test signs in once more as the same person instead.
 * Without the `X-Session-Cookie` header the API hands the tokens back in the
 * answer, as it does for the phone, and leaves the browser's session cookie
 * alone.
 */
export const apiHeaders = async (page: Page, email: string, password: string) => {
  const response: APIResponse = await whenAllowed(() =>
    page.request.post(`${apiUrl}/auth/login`, { data: { email, password } }),
  );
  expect(response.ok(), `signing in as ${email} for the test's own API calls`).toBe(true);
  const body = await response.json();
  return { authorization: `Bearer ${(body.data ?? body).access_token}` };
};

/** The first area of the first floor plan, as the QR code on its label would open it. */
export const firstZone = async (page: Page, headers: Record<string, string>) => {
  const response = await page.request.get(`${apiUrl}/five-s-layouts`, { headers });
  const plan = (await response.json()).data[0];
  return { planId: plan.id as string, zoneId: plan.zones[0].id as string };
};
