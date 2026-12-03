import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * A person's certificates (with the day each ends) and CV on their work profile (PLAN_V2 M4; rules in
 * operations/credentials.ts).
 */
export class AddOperationsPersonCredentials1781267000004 implements MigrationInterface {
  name = 'AddOperationsPersonCredentials1781267000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE person_profiles ADD COLUMN IF NOT EXISTS certificates jsonb NOT NULL DEFAULT '[]'`);
    await queryRunner.query(`ALTER TABLE person_profiles ADD COLUMN IF NOT EXISTS cv jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE person_profiles DROP COLUMN IF EXISTS cv`);
    await queryRunner.query(`ALTER TABLE person_profiles DROP COLUMN IF EXISTS certificates`);
  }
}
