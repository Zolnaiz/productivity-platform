import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Career (PLAN_V2 M7; rules in operations/career.ts): what a position asks of somebody promoted into it, the position
 * a person aims for and when they started, and promotion as a kind of request in the approval matrix.
 */
export class AddOperationsCareer1781266500000 implements MigrationInterface {
  name = 'AddOperationsCareer1781266500000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS min_q_level smallint CHECK (min_q_level IS NULL OR min_q_level BETWEEN 1 AND 5)`,
    );
    await queryRunner.query(
      `ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS min_years smallint CHECK (min_years IS NULL OR min_years BETWEEN 0 AND 50)`,
    );
    await queryRunner.query(
      `ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS min_rating smallint CHECK (min_rating IS NULL OR min_rating BETWEEN 1 AND 5)`,
    );
    await queryRunner.query(`ALTER TABLE person_profiles ADD COLUMN IF NOT EXISTS target_position varchar(120)`);
    await queryRunner.query(`ALTER TABLE person_profiles ADD COLUMN IF NOT EXISTS hired_on date`);
    await queryRunner.query(`ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_type_check`);
    await queryRunner.query(`
      ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_type_check
        CHECK (type IN ('cross_unit_task', 'skill', 'over_limit', 'job_grade', 'promotion'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_type_check`);
    await queryRunner.query(`
      ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_type_check
        CHECK (type IN ('cross_unit_task', 'skill', 'over_limit', 'job_grade'))
    `);
    await queryRunner.query(`ALTER TABLE person_profiles DROP COLUMN IF EXISTS hired_on`);
    await queryRunner.query(`ALTER TABLE person_profiles DROP COLUMN IF EXISTS target_position`);
    for (const column of ['min_rating', 'min_years', 'min_q_level']) {
      await queryRunner.query(`ALTER TABLE position_requirements DROP COLUMN IF EXISTS ${column}`);
    }
  }
}
