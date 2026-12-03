import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The KPIs a directive is measured by (PLAN_V2 M14): ids of the organisation's M&E indicators (me_indicators), read
 * with their latest value and status on every list of directives.
 */
export class AddOperationsDirectiveIndicators1781267000005 implements MigrationInterface {
  name = 'AddOperationsDirectiveIndicators1781267000005';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE directives ADD COLUMN IF NOT EXISTS indicator_ids jsonb NOT NULL DEFAULT '[]'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE directives DROP COLUMN IF EXISTS indicator_ids`);
  }
}
