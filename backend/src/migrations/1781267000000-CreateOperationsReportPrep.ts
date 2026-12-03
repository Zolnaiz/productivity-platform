import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * K5, time spent preparing the monthly report (rules in operations/report-prep.ts): whoever prepares a month's
 * report records how long it took and whether by hand (the baseline) or with the system.
 */
export class CreateOperationsReportPrep1781267000000 implements MigrationInterface {
  name = 'CreateOperationsReportPrep1781267000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS report_prep_times (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        period varchar(7) NOT NULL CHECK (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
        user_id varchar NOT NULL,
        method varchar(10) NOT NULL CHECK (method IN ('manual', 'system')),
        minutes integer NOT NULL CHECK (minutes BETWEEN 1 AND 2400),
        note varchar(200) NOT NULL DEFAULT ''
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_report_prep_times_period ON report_prep_times (organization_id, period)`);
    // One time per person, month and method; a removed one does not block recording it again.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_report_prep_times_one ON report_prep_times (organization_id, period, user_id, method) WHERE "deletedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS report_prep_times`);
  }
}
