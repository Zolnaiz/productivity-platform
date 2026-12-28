/** Unit test for log-safe.ts: what may and may not reach the server's log. */
import { bodyFields, maskEmail, requestIdFrom, safeUrl } from './log-safe';

describe('safeUrl', () => {
  it('masks an invitation and a reset token, which are as good as an account', () => {
    expect(safeUrl('/api/auth/invitations/token/abc123')).toBe('/api/auth/invitations/token/***');
    expect(safeUrl('/api/auth/invitations/token/abc123/accept')).toBe('/api/auth/invitations/token/***/accept');
    expect(safeUrl('/reset-password/abc123')).toBe('/reset-password/***');
    expect(safeUrl('/confirm-email/abc.def.ghi')).toBe('/confirm-email/***');
  });

  it('keeps the names of a query and drops its values', () => {
    expect(safeUrl('/api/users?search=Bat&page=2')).toBe('/api/users?search&page');
  });

  it('leaves an ordinary path alone', () => {
    expect(safeUrl('/api/tasks/7f/comments')).toBe('/api/tasks/7f/comments');
  });
});

describe('bodyFields', () => {
  it('names the fields and says nothing of what was written', () => {
    expect(bodyFields({ summary: 'Private words', hours: 3 })).toEqual(['summary', 'hours']);
    expect(bodyFields(undefined)).toEqual([]);
    expect(bodyFields(['a'])).toEqual([]);
  });
});

describe('maskEmail', () => {
  it('keeps the first letter and the domain', () => {
    expect(maskEmail('bat@example.mn')).toBe('b***@example.mn');
    expect(maskEmail('nonsense')).toBe('***');
  });
});

describe('requestIdFrom', () => {
  it('uses a plain id, and the first of several', () => {
    expect(requestIdFrom(' request-123 ')).toBe('request-123');
    expect(requestIdFrom(['request-123', 'request-456'])).toBe('request-123');
  });

  it('makes its own when there is none, or when the header would write into the log', () => {
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4/;
    expect(requestIdFrom(undefined)).toMatch(uuid);
    expect(requestIdFrom('a\n{"event":"forged"}')).toMatch(uuid);
    expect(requestIdFrom('x'.repeat(101))).toMatch(uuid);
  });
});
