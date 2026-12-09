import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Push to phones (PLAN_V2 §2; rules in operations/push.ts): the devices that can receive a person's notifications,
 * one row per FCM token.
 */
export class CreateOperationsPushDevices1781267000011 implements MigrationInterface {
  name = 'CreateOperationsPushDevices1781267000011';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS push_devices (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        user_id varchar NOT NULL,
        token varchar(4096) NOT NULL,
        platform varchar(8) NOT NULL DEFAULT 'android',
        last_seen_at timestamptz NOT NULL DEFAULT now()
      )
    `);
    await queryRunner.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_push_devices_token ON push_devices (token)`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_push_devices_user ON push_devices (user_id)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS push_devices`);
  }
}
