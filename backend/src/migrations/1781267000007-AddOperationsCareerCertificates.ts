import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The certificates a position asks of somebody promoted into it (PLAN_V2 M7): names matched against the certificates
 * on a person's profile (person_profiles.certificates) that have not ended.
 */
export class AddOperationsCareerCertificates1781267000007 implements MigrationInterface {
  name = 'AddOperationsCareerCertificates1781267000007';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE position_requirements ADD COLUMN IF NOT EXISTS required_certificates jsonb NOT NULL DEFAULT '[]'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE position_requirements DROP COLUMN IF EXISTS required_certificates`);
  }
}
