/** Unit test for apiUrlCheck.ts: which VITE_API_URL values a production build may be made with. */
import { describe, expect, it } from 'vitest';
import { apiUrlProblem, assertBuildableApiUrl } from './apiUrlCheck';

describe('the API address a build is made with', () => {
  it('accepts a path on the same site, a full address, or nothing', () => {
    expect(apiUrlProblem('/api')).toBeNull();
    expect(apiUrlProblem('https://example.test/api')).toBeNull();
    expect(apiUrlProblem('http://127.0.0.1:3000/api')).toBeNull();
    expect(apiUrlProblem(undefined)).toBeNull();
    expect(apiUrlProblem('')).toBeNull();
  });

  it('refuses the path Git Bash makes of "/api", and says how to build instead', () => {
    // What broke the production web: MSYS path conversion during `docker compose build`.
    expect(apiUrlProblem('C:/Program Files/Git/api')).toContain('MSYS_NO_PATHCONV=1');
    expect(apiUrlProblem('C:\\Program Files\\Git\\api')).toContain('MSYS_NO_PATHCONV=1');
  });

  it('refuses anything that is neither a path nor an http address', () => {
    expect(apiUrlProblem('api')).toContain('must be a path');
    expect(apiUrlProblem('ftp://example.test')).toContain('must be a path');
  });

  it('stops the build with the reason', () => {
    expect(() => assertBuildableApiUrl('C:/Program Files/Git/api')).toThrow('MSYS_NO_PATHCONV=1');
    expect(() => assertBuildableApiUrl('/api')).not.toThrow();
  });
});
