/** Unit test for session-cookie.ts: reading the refresh token from the browser's cookies. */
import { REFRESH_COOKIE, readRefreshCookie } from './session-cookie';

const withCookie = (cookie?: string) => ({ headers: cookie === undefined ? {} : { cookie } });

describe('readRefreshCookie', () => {
  it('finds the token among the other cookies, decoded', () => {
    expect(readRefreshCookie(withCookie(`theme=dark; ${REFRESH_COOKIE}=a%2Eb.c; lang=mn`))).toBe('a.b.c');
  });

  it('reads no cookie, or an empty one, as no token', () => {
    expect(readRefreshCookie(withCookie())).toBeUndefined();
    expect(readRefreshCookie(withCookie(`${REFRESH_COOKIE}=`))).toBeUndefined();
  });

  it('reads a malformed escape as no token rather than failing the request', () => {
    expect(readRefreshCookie(withCookie(`${REFRESH_COOKIE}=%E0%A4%A`))).toBeUndefined();
  });
});
