import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Positions as their own records (PLAN_V2 M1; rules in operations/positions.ts): each position row gets its unit,
 * its number of seats and the position it reports to, and a person's extra positions are kept with their start and
 * end. The approval committee (PLAN_V2 M5; operations/approvals.ts): a request waiting at a committee step keeps
 * its members and their votes.
 */
export class AddOperationsPositionsCommittee1781267000010 implements MigrationInterface {
  name = 'AddOperationsPositionsCommittee1781267000010';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS department_id varchar`);
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS headcount smallint`);
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS reports_to_key varchar(120)`);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS position_extras (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        user_id varchar NOT NULL,
        position_key varchar(120) NOT NULL,
        position varchar(120) NOT NULL,
        started_at timestamptz NOT NULL DEFAULT now(),
        ended_at timestamptz,
        assigned_by varchar NOT NULL,
        ended_by varchar
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_position_extras_person ON position_extras (organization_id, user_id)`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_position_extras_position ON position_extras (organization_id, position_key)`);
    await queryRunner.query(`ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS committee jsonb NOT NULL DEFAULT '[]'`);
    await queryRunner.query(`ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS votes jsonb NOT NULL DEFAULT '[]'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE approval_requests DROP COLUMN IF EXISTS votes`);
    await queryRunner.query(`ALTER TABLE approval_requests DROP COLUMN IF EXISTS committee`);
    await queryRunner.query(`DROP TABLE IF EXISTS position_extras`);
    await queryRunner.query(`ALTER TABLE position_requirements DROP COLUMN IF EXISTS reports_to_key`);
    await queryRunner.query(`ALTER TABLE position_requirements DROP COLUMN IF EXISTS headcount`);
    await queryRunner.query(`ALTER TABLE position_requirements DROP COLUMN IF EXISTS department_id`);
  }
}
