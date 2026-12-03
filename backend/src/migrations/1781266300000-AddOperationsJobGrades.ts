import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Job architecture (PLAN_V2 M5; rules in operations/jobs.ts): a position's job family, description and grade (six
 * factors, their weighted score, and whether it is proposed or approved), the person's level Q1-Q5, and a new kind of
 * request - a grade waiting for approval - in the approval matrix.
 */
export class AddOperationsJobGrades1781266300000 implements MigrationInterface {
  name = 'AddOperationsJobGrades1781266300000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS job_family varchar(80)`);
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS description text NOT NULL DEFAULT ''`);
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS grade_factors jsonb`);
    await queryRunner.query(
      `ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS grade_score numeric(4,2) CHECK (grade_score IS NULL OR grade_score BETWEEN 1 AND 5)`,
    );
    await queryRunner.query(`
      ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS grade_status varchar(10) NOT NULL DEFAULT 'none'
        CHECK (grade_status IN ('none', 'proposed', 'approved'))
    `);
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS graded_by varchar`);
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS graded_at timestamptz`);

    await queryRunner.query(
      `ALTER TABLE person_profiles ADD COLUMN IF NOT EXISTS q_level smallint CHECK (q_level IS NULL OR q_level BETWEEN 1 AND 5)`,
    );

    await queryRunner.query(`ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_type_check`);
    await queryRunner.query(`
      ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_type_check
        CHECK (type IN ('cross_unit_task', 'skill', 'over_limit', 'job_grade'))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE approval_requests DROP CONSTRAINT IF EXISTS approval_requests_type_check`);
    await queryRunner.query(`
      ALTER TABLE approval_requests ADD CONSTRAINT approval_requests_type_check
        CHECK (type IN ('cross_unit_task', 'skill', 'over_limit'))
    `);
    await queryRunner.query(`ALTER TABLE person_profiles DROP COLUMN IF EXISTS q_level`);
    for (const column of ['graded_at', 'graded_by', 'grade_status', 'grade_score', 'grade_factors', 'description', 'job_family']) {
      await queryRunner.query(`ALTER TABLE position_requirements DROP COLUMN IF EXISTS ${column}`);
    }
  }
}
