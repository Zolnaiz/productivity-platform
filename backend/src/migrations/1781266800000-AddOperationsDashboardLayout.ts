import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Each person's own home page layout (PLAN_V2 M10; rules in operations/dashboard-layout.ts). Empty means the page's
 * default order with every widget shown, as before this column existed.
 */
export class AddOperationsDashboardLayout1781266800000 implements MigrationInterface {
  name = 'AddOperationsDashboardLayout1781266800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE person_profiles ADD COLUMN IF NOT EXISTS dashboard_layout jsonb NOT NULL DEFAULT '[]'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE person_profiles DROP COLUMN IF EXISTS dashboard_layout`);
  }
}
