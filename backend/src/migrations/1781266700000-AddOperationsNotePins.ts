import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Pins (PLAN_V2 M3): a personal note may be pinned, carry a day to be reminded on, and become a task. The reminder is
 * sent once (reminded_at); the index finds the day's pins for the morning round.
 */
export class AddOperationsNotePins1781266700000 implements MigrationInterface {
  name = 'AddOperationsNotePins1781266700000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE personal_notes ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE personal_notes ADD COLUMN IF NOT EXISTS remind_on date`);
    await queryRunner.query(`ALTER TABLE personal_notes ADD COLUMN IF NOT EXISTS reminded_at timestamptz`);
    await queryRunner.query(`ALTER TABLE personal_notes ADD COLUMN IF NOT EXISTS task_id uuid`);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS idx_personal_notes_remind ON personal_notes (remind_on) WHERE remind_on IS NOT NULL AND reminded_at IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS idx_personal_notes_remind`);
    for (const column of ['task_id', 'reminded_at', 'remind_on', 'pinned']) {
      await queryRunner.query(`ALTER TABLE personal_notes DROP COLUMN IF EXISTS ${column}`);
    }
  }
}
