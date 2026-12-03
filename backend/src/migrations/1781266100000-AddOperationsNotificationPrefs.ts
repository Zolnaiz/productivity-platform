import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Each person's choice of which notifications also go by e-mail (PLAN_V2 §2; rules in
 * operations/notification-prefs.ts). Empty means everything, as before this column existed.
 */
export class AddOperationsNotificationPrefs1781266100000 implements MigrationInterface {
  name = 'AddOperationsNotificationPrefs1781266100000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE person_profiles ADD COLUMN IF NOT EXISTS notification_email jsonb NOT NULL DEFAULT '{}'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE person_profiles DROP COLUMN IF EXISTS notification_email`);
  }
}
