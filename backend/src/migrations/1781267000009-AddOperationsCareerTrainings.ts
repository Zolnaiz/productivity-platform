import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The trainings a position asks of somebody promoted into it (PLAN_V2 M7): names matched against the person's formal
 * development goals (development_goals) that are done and verified.
 */
export class AddOperationsCareerTrainings1781267000009 implements MigrationInterface {
  name = 'AddOperationsCareerTrainings1781267000009';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS required_trainings jsonb NOT NULL DEFAULT '[]'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE position_requirements DROP COLUMN IF EXISTS required_trainings`);
  }
}
