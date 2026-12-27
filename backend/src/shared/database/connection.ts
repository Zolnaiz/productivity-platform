/**
 * How this backend connects to PostgreSQL, in one place for everything that does: the app (database.module.ts), the
 * migration CLI (migrations/data-source.ts) and scripts/check-attachments.ts. They disagreed before: the app accepted
 * any certificate at all, and the scripts only a publicly trusted one.
 */
import { readFileSync } from 'node:fs';
import { DataSource, DataSourceOptions } from 'typeorm';

/** Reads one setting: ConfigService in the app, process.env in the scripts. */
export type Setting = (name: string) => unknown;

export const toBoolean = (value: unknown, defaultValue = false) => {
  if (value === undefined || value === null || value === '') return defaultValue;
  if (typeof value === 'boolean') return value;
  return String(value).toLowerCase() === 'true';
};

const toNumber = (value: unknown, defaultValue: number) =>
  value === undefined || value === null || value === '' ? defaultValue : Number(value);

/**
 * TLS to the database, or `false`. The server's certificate is checked, against DB_SSL_CA (a PEM file) for a server
 * with an authority of its own: unchecked, whoever sits between the two reads and changes everything, encrypted or
 * not. DB_SSL_VERIFY=false gives that up, and has to be asked for.
 */
export const databaseTls = (setting: Setting) => {
  if (!toBoolean(setting('DB_SSL'))) return false;
  const authority = setting('DB_SSL_CA');
  return {
    rejectUnauthorized: toBoolean(setting('DB_SSL_VERIFY'), true),
    ...(authority ? { ca: readFileSync(String(authority), 'utf8') } : {}),
  };
};

/**
 * Limits for the requests' connections. The driver's own are ten connections and no end to any wait: with the
 * database stuck, or one query running away, every request then waits behind it for ever, and the server looks up
 * while answering nobody. With these the few affected requests fail and the rest go on.
 */
export const poolLimits = (setting: Setting) => ({
  max: toNumber(setting('DB_POOL_MAX'), 20),
  // Waiting for a free connection, or for the server to accept a new one.
  connectionTimeoutMillis: 10_000,
  statement_timeout: toNumber(setting('DB_STATEMENT_TIMEOUT_MS'), 30_000),
  // A transaction left open holds its locks against everybody else.
  idle_in_transaction_session_timeout: 60_000,
  keepAlive: true,
});

/**
 * Opens the app's connection. Pending migrations run first, on a connection of their own without the limits above:
 * building an index on a grown table may rightly take minutes, and cancelled halfway it would stop every start.
 */
export const openDatabase = async (options: DataSourceOptions) => {
  if (options.migrationsRun) {
    const upgrade = new DataSource({ ...options, entities: [], synchronize: false, extra: {} } as DataSourceOptions);
    await upgrade.initialize();
    await upgrade.destroy();
  }
  return new DataSource({ ...options, migrationsRun: false } as DataSourceOptions).initialize();
};
