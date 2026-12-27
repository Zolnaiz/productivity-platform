/** Unit test for connection.ts: TLS and the limits, as read from the settings. */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { databaseTls, poolLimits } from './connection';

const from = (settings: Record<string, unknown>) => (name: string) => settings[name];

describe('databaseTls', () => {
  it('is off unless asked for', () => {
    expect(databaseTls(from({}))).toBe(false);
    expect(databaseTls(from({ DB_SSL: 'false', DB_SSL_CA: '/nowhere' }))).toBe(false);
  });

  it('checks the server’s certificate, and stops only when told to', () => {
    expect(databaseTls(from({ DB_SSL: 'true' }))).toEqual({ rejectUnauthorized: true });
    expect(databaseTls(from({ DB_SSL: true, DB_SSL_VERIFY: '' }))).toEqual({ rejectUnauthorized: true });
    expect(databaseTls(from({ DB_SSL: true, DB_SSL_VERIFY: 'false' }))).toEqual({ rejectUnauthorized: false });
  });

  it('trusts the authority it is given, and does not start without a file it was promised', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'ca-')), 'ca.pem');
    writeFileSync(file, 'PEM');
    expect(databaseTls(from({ DB_SSL: true, DB_SSL_CA: file }))).toEqual({ rejectUnauthorized: true, ca: 'PEM' });
    expect(() => databaseTls(from({ DB_SSL: true, DB_SSL_CA: `${file}.missing` }))).toThrow(/ENOENT/);
  });
});

describe('poolLimits', () => {
  it('bounds every wait, by the settings where there are any', () => {
    expect(poolLimits(from({}))).toMatchObject({ max: 20, statement_timeout: 30_000, connectionTimeoutMillis: 10_000 });
    expect(poolLimits(from({ DB_POOL_MAX: '5', DB_STATEMENT_TIMEOUT_MS: 1000 }))).toMatchObject({ max: 5, statement_timeout: 1000 });
  });
});
