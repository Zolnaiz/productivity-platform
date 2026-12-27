import axios from 'axios';
import { noteAnsweredRead, noteFailedRead } from './unreadData';

// API суурь URL
// Same origin by default: the dev server and the production nginx both pass
// /api to the API. The session cookie is SameSite=Strict, so an API on another
// site would never receive it.
export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

export const isDemoEnabled = () => import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEMO_MODE === 'true';

/**
 * The demo workspace is a setting of this browser, not a credential: nothing
 * it unlocks reaches a server. So it, unlike a real session, is kept in
 * storage and survives a reload.
 */
const DEMO_SESSION_KEY = 'demoSession';

export const isDemoMode = () => isDemoEnabled() && localStorage.getItem(DEMO_SESSION_KEY) === 'true';

export const startDemoSession = () => localStorage.setItem(DEMO_SESSION_KEY, 'true');

/**
 * The access token, held in this module's memory and nowhere else.
 *
 * Browser storage is readable by any script that runs on the page, so a token
 * kept there could be carried off by one cross-site-scripting slip and used
 * until it expired. Memory goes with the tab. A reload or a new tab starts
 * without one and gets a fresh one from the refresh cookie ([refreshSession]),
 * which is HttpOnly - no script can read that either.
 */
let accessToken: string | null = null;

export const getAccessToken = () => accessToken;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

/**
 * Whether a failed request may be answered from the demo data instead.
 *
 * In the demo, always. In development, only when the server could not be
 * reached at all - not when it answered: a 400 or a 403 from a real server is
 * a real answer, and dressing it up as demo data hid a plan editor whose every
 * save was being refused.
 */
export const shouldUseDemoFallback = (error?: unknown) =>
  isDemoMode() ||
  (import.meta.env.DEV && !(error as { response?: unknown } | undefined)?.response);

/**
 * Credentials that versions before 2026-11 kept in storage, where a script
 * could read them. Removed wherever a session starts or ends.
 */
export const forgetStoredCredentials = () => {
  localStorage.removeItem('token');
  localStorage.removeItem('refreshToken');
};

/**
 * `sessionStorage` holds what belongs to one sign-in - never a credential -
 * such as a refusal not worth asking again (people.service). It outlives a
 * reload of the page, as the sign-in does, and is emptied whenever a session
 * starts or ends, so nothing from one person's session reaches the next.
 */
const forgetSessionMemos = () => {
  try {
    sessionStorage.clear();
  } catch {
    // Storage blocked: there was nothing kept to forget.
  }
};

/**
 * A sign-in begins: its token in memory, nothing left from before - the demo flag included. Left set, it made every
 * personal page (goals, notes) read this browser's sample data instead of the account (productivity.service
 * hasRealAccessToken), so what was added on the phone never showed.
 */
export const startSession = (token: string) => {
  accessToken = token;
  localStorage.removeItem(DEMO_SESSION_KEY);
  forgetStoredCredentials();
  forgetSessionMemos();
};

/** Signs this tab out: the token in memory, the demo flag, the profile kept for the next load. */
export const clearSession = () => {
  accessToken = null;
  localStorage.removeItem(DEMO_SESSION_KEY);
  localStorage.removeItem('user');
  forgetStoredCredentials();
  forgetSessionMemos();
};

export const unwrapApiResponse = <T>(response: T | { data: T }): T => {
  if (response && typeof response === 'object' && 'data' in response) {
    return response.data;
  }

  return response;
};

export const normalizeTokenResponse = (response: any) => {
  const data = unwrapApiResponse(response);

  return {
    token: data?.token || data?.access_token || '',
    refreshToken: data?.refreshToken || data?.refresh_token || '',
  };
};

/**
 * A unique id for a record created in the demo workspace.
 *
 * `Date.now()` alone is not unique: creating several records in one pass — the
 * "Red-tag tasks" button raises one per open tag — produced colliding ids, so
 * updating one record silently updated every other created in the same
 * millisecond.
 */
export const localId = (prefix = 'local') => {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}-${globalThis.crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

export const createRequestId = () => {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }

  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
};

/**
 * Asks the server to keep the refresh token in an HttpOnly cookie instead of
 * handing it to this page, where any script could read it. The phone app does
 * not send this and keeps its token in the device's secure storage.
 */
const SESSION_COOKIE_HEADER = { 'X-Session-Cookie': 'true' };

// Axios instance үүсгэх
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    ...SESSION_COOKIE_HEADER,
  },
  withCredentials: true,
  timeout: 30000,
});

/** How long to wait before sending again a request whose answer was lost. */
export const NETWORK_RETRY_DELAY_MS = 1000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Whether the server said the session is over.
 *
 * Only that signs a person out. A gateway answering for a server that is being restarted, a request to slow down, a
 * dropped connection - none of them says anything about the session, and all of them pass.
 */
export const isSessionOver = (error: unknown) => {
  const status = (error as { response?: { status?: number } } | undefined)?.response?.status;
  return status !== undefined && status >= 400 && status < 500 && ![408, 425, 429].includes(status);
};

/** The refresh under way, which every caller that needs one waits for. */
let refreshing: Promise<string> | null = null;

/**
 * A new access token, from the HttpOnly refresh cookie, kept in memory.
 *
 * Called when a page loads with a session to restore, and when a request is
 * refused because the token has expired. Several requests refused at once -
 * a page that loads four lists - share one refresh rather than each starting
 * their own.
 *
 * A browser signed in before the cookie existed still holds its refresh token
 * in storage: it is sent once, the server answers with the cookie, and the
 * stored copy is removed.
 *
 * Asked once more when the server did not really answer; see [isSessionOver].
 */
export const refreshSession = (): Promise<string> =>
  (refreshing ??= (async () => {
    const legacy = localStorage.getItem('refreshToken');
    const ask = () =>
      axios.post(`${API_BASE_URL}/auth/refresh`, legacy ? { refreshToken: legacy } : {}, {
        headers: SESSION_COOKIE_HEADER,
        withCredentials: true,
      });
    const response = await ask().catch(async (error) => {
      if (isSessionOver(error)) throw error;
      await wait(NETWORK_RETRY_DELAY_MS);
      return ask();
    });
    const { token } = normalizeTokenResponse(response.data);

    if (!token) {
      throw new Error('Refresh response did not include an access token');
    }

    accessToken = token;
    forgetStoredCredentials();
    return token;
  })().finally(() => {
    refreshing = null;
  }));

// Request интерсептор
api.interceptors.request.use(
  (config) => {
    const token = accessToken;
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    config.headers['X-Request-Id'] = config.headers['X-Request-Id'] || createRequestId();
    // Every POST carries a key of its own, kept across retries of the same request: if the answer is lost and the
    // request goes again, the server sends back the first answer instead of making a second copy (backend
    // shared/idempotency; the phone has done this for its kept changes from the start). STATUS P2-18.
    if (config.method?.toLowerCase() === 'post' && !config.headers['Idempotency-Key']) {
      config.headers['Idempotency-Key'] = createRequestId();
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

/**
 * Endpoints where a 401 is the answer, not an expired session.
 *
 * Signing in with the wrong password returns 401. Retrying it with a refreshed
 * token is meaningless — there is no session yet — and the redirect that
 * follows reloads the page, discarding the very message that explains what
 * went wrong. So these paths report their 401 to the caller untouched.
 */
const isAuthChallengeUrl = (url?: string) =>
  Boolean(url && /\/auth\/(login|register|refresh|forgot-password|reset-password)$/.test(url));

/**
 * Whether a request whose answer never came may simply be sent again: reading (GET), replacing (PUT) and a POST
 * with its Idempotency-Key are the same however often they arrive. A PATCH or DELETE is not retried: its second
 * arrival could answer differently (a 404 for a delete that worked), and the person sees the failure instead.
 */
export const mayResend = (config?: { method?: string; headers?: Record<string, unknown> }) => {
  const method = config?.method?.toLowerCase();
  return method === 'get' || method === 'put' || (method === 'post' && Boolean(config?.headers?.['Idempotency-Key']));
};

// Response интерсептор
api.interceptors.response.use(
  (response) => {
    noteAnsweredRead(response.config);
    return response;
  },
  async (error) => {
    const originalRequest = error.config;

    // No answer at all - the connection dropped or timed out - is sent once more, a moment later, when that is safe.
    if (originalRequest && !error.response && !axios.isCancel(error) && !originalRequest._resent && mayResend(originalRequest)) {
      originalRequest._resent = true;
      await wait(NETWORK_RETRY_DELAY_MS);
      return api(originalRequest);
    }

    // Token хүчингүй болвол шинээр авах
    if (error.response?.status === 401 && !originalRequest._retry) {
      if (isDemoMode() || isAuthChallengeUrl(originalRequest?.url)) {
        return Promise.reject(error);
      }

      originalRequest._retry = true;
      
      try {
        const token = await refreshSession();

        originalRequest.headers.Authorization = `Bearer ${token}`;
        return api(originalRequest);
      } catch (refreshError) {
        // Refresh token бас хүчингүй бол нэвтрэх хуудас руу шилжих. Not when the server merely did not answer: this
        // request fails, the page says so, and the next one asks again.
        if (isSessionOver(refreshError)) {
          clearSession();
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      }
    }

    // The page frame says that something here was not read, whatever the page itself makes of the failure.
    if (!axios.isCancel(error)) noteFailedRead(originalRequest, error.response?.status);
    return Promise.reject(error);
  }
);

// Ерөнхий API функцүүд
export const get = async <T>(url: string, params?: any): Promise<T> => {
  const response = await api.get<T | { data: T }>(url, { params });
  return unwrapApiResponse(response.data);
};

export const post = async <T>(url: string, data?: any): Promise<T> => {
  const response = await api.post<T | { data: T }>(url, data);
  return unwrapApiResponse(response.data);
};

export const put = async <T>(url: string, data?: any): Promise<T> => {
  const response = await api.put<T | { data: T }>(url, data);
  return unwrapApiResponse(response.data);
};

export const patch = async <T>(url: string, data?: any): Promise<T> => {
  const response = await api.patch<T | { data: T }>(url, data);
  return unwrapApiResponse(response.data);
};

export const del = async <T>(url: string): Promise<T> => {
  const response = await api.delete<T | { data: T }>(url);
  return unwrapApiResponse(response.data);
};

export { api };
export default api;
