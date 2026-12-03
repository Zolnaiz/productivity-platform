import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Monitoring and evaluation (operations/me-framework.ts, productivity-accounts.ts): pillars, indicators with a
 * baseline and a target, the values typed for each month, and each department's monthly output and payroll.
 */
export class CreateOperationsMonitoringEvaluation1781267000001 implements MigrationInterface {
  name = 'CreateOperationsMonitoringEvaluation1781267000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const month = (column: string, nullable = false) =>
      `${column} varchar(7) ${nullable ? '' : 'NOT NULL'} CHECK (${column} IS NULL OR ${column} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')`;

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS me_pillars (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        name varchar(80) NOT NULL,
        description varchar(400) NOT NULL DEFAULT '',
        position smallint NOT NULL DEFAULT 0
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_me_pillars_org ON me_pillars (organization_id)`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS me_indicators (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        pillar_id uuid,
        name varchar(160) NOT NULL,
        unit varchar(20) NOT NULL DEFAULT '',
        direction varchar(6) NOT NULL DEFAULT 'higher' CHECK (direction IN ('higher', 'lower')),
        source varchar(20) NOT NULL DEFAULT 'manual',
        department_id uuid,
        ${month('baseline_period', true)},
        baseline_value numeric(16, 4),
        ${month('target_period', true)},
        target_value numeric(16, 4),
        weight smallint NOT NULL DEFAULT 1 CHECK (weight BETWEEN 0 AND 100),
        forecast_method varchar(8) NOT NULL DEFAULT 'trend' CHECK (forecast_method IN ('trend', 'growth')),
        created_by varchar
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_me_indicators_org ON me_indicators (organization_id)`);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS me_values (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        indicator_id uuid NOT NULL,
        ${month('period')},
        value numeric(16, 4) NOT NULL,
        entered_by varchar
      )
    `);
    // One value per indicator and month; a removed one does not block typing it again.
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_me_values_one ON me_values (indicator_id, period) WHERE "deletedAt" IS NULL`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS department_outputs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        department_id uuid NOT NULL,
        ${month('period')},
        output numeric(16, 2) NOT NULL CHECK (output >= 0),
        payroll numeric(16, 2) CHECK (payroll IS NULL OR payroll >= 0),
        note varchar(300) NOT NULL DEFAULT '',
        entered_by varchar
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_department_outputs_period ON department_outputs (organization_id, period)`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS uq_department_outputs_one ON department_outputs (department_id, period) WHERE "deletedAt" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS department_outputs`);
    await queryRunner.query(`DROP TABLE IF EXISTS me_values`);
    await queryRunner.query(`DROP TABLE IF EXISTS me_indicators`);
    await queryRunner.query(`DROP TABLE IF EXISTS me_pillars`);
  }
}
