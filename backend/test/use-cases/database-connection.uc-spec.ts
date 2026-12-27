/** The database connection against a real server: a runaway query is stopped, a migration is not. */
import { DataSource, DataSourceOptions, MigrationInterface, QueryRunner } from 'typeorm';
import { openDatabase, poolLimits } from '../../src/shared/database/connection';
import { useCaseEnv } from './app';

class SlowUpgrade1700000000001 implements MigrationInterface {
  async up(runner: QueryRunner) {
    await runner.query('SELECT pg_sleep(0.6)');
  }
  async down() {}
}

let db: DataSource;

afterAll(async () => {
  await db?.query('DROP TABLE IF EXISTS connection_test_migrations');
  await db?.destroy();
});

it('stops a query that runs too long and goes on, while a slow migration is let finish', async () => {
  useCaseEnv();
  const settings: Record<string, unknown> = { DB_POOL_MAX: 2, DB_STATEMENT_TIMEOUT_MS: 200 };
  db = await openDatabase({
    type: 'postgres',
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    migrations: [SlowUpgrade1700000000001],
    migrationsTableName: 'connection_test_migrations',
    migrationsRun: true,
    extra: poolLimits((name) => settings[name]),
  } as DataSourceOptions);
  expect(await db.query('SELECT name FROM connection_test_migrations')).toEqual([{ name: 'SlowUpgrade1700000000001' }]);

  // More of them than there are connections: without the limit the last would wait for the first ones to end.
  const stuck = await Promise.allSettled([1, 2, 3, 4].map(() => db.query('SELECT pg_sleep(30)')));
  expect(stuck.map((query) => query.status === 'rejected' && query.reason.code)).toEqual(['57014', '57014', '57014', '57014']);
  expect(await db.query('SELECT 1 AS one')).toEqual([{ one: 1 }]);
});
