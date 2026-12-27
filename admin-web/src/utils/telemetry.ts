/**
 * Tells this site's own server that a page broke or was opened (backend shared/telemetry), which passes it on to
 * Sentry and PostHog if the operator set them up. The browser never talks to those services, and what is sent names
 * no person: an error's class and place in the code, a page's address, and an id made anew on each load.
 *
 * Nothing is sent until the server says it wants it (GET /version), nor from the demo workspace. Plain fetch, not
 * services/api: a report must not be retried, refresh a session or show a notice of its own.
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { API_BASE_URL, getAccessToken, isDemoMode } from '../services/api';

interface Wants {
  errors: boolean;
  usage: boolean;
}
const NOTHING: Wants = { errors: false, usage: false };

/** Errors reported per page load at most, each once: a loop that throws is one trouble. */
const MAX_ERRORS = 10;

let asked: Promise<Wants> | null = null;
let visit = '';
const reported = new Set<string>();

const wants = () =>
  (asked ??= fetch(`${API_BASE_URL}/version`)
    .then((response) => response.json())
    .then((body) => ({ ...NOTHING, ...(body?.data ?? body)?.telemetry }))
    .catch(() => NOTHING));

/** A random UUID, also on plain http where the browser has no crypto.randomUUID. */
const randomId = () =>
  '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (digit) =>
    (Number(digit) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(digit) / 4)))).toString(16),
  );

const send = (path: string, body: object) => {
  const token = getAccessToken();
  return fetch(`${API_BASE_URL}/telemetry/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ platform: 'web', ...body }),
    keepalive: true,
  }).then(
    () => undefined,
    () => undefined,
  );
};

/** The stack without its first lines, where Chrome puts the message. */
const framesOnly = (stack = '') =>
  stack
    .split('\n')
    .filter((line) => /:\d+:\d+\)?$/.test(line))
    .join('\n')
    .slice(0, 10_000);

/**
 * Not ours to fix: a request that failed (the server reports its own failures) and a page file replaced by a deploy
 * (reloadAfterDeploy).
 */
const isExpected = (error: Error & { isAxiosError?: boolean }) =>
  Boolean(error.isAxiosError) || error.name === 'AbortError' || /dynamically imported module|module script failed/i.test(error.message);

export const reportError = async (error: unknown) => {
  if (!(error instanceof Error) || isExpected(error) || isDemoMode()) return;
  const type = /^[\w.$<>]{1,80}$/.test(error.name) ? error.name : 'Error';
  const stack = framesOnly(error.stack);
  const key = `${type}\n${stack}`;
  if (reported.has(key) || reported.size >= MAX_ERRORS) return;
  reported.add(key);
  if ((await wants()).errors) await send('errors', { type, stack, screen: window.location.pathname });
};

/** Listens for what no page caught; the error screen reports what it catches itself (main.tsx). */
export const watchForErrors = () => {
  window.addEventListener('error', (event) => void reportError(event.error));
  window.addEventListener('unhandledrejection', (event) => void reportError(event.reason));
};

/** Counts the signed-in pages opened (Layout). */
export const useScreenCount = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    if (isDemoMode()) return;
    void wants().then(({ usage }) => {
      if (usage) void send('screens', { screen: pathname, visit: (visit ||= randomId()) });
    });
  }, [pathname]);
};
