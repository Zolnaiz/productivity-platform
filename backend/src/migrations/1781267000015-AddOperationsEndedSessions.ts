import { MigrationInterface, QueryRunner } from 'typeorm';

/** The sign-ins a person has ended one by one, so leaving on one device leaves the others signed in (auth/live-account.ts). */
export class AddOperationsEndedSessions1781267000015 implements MigrationInterface {
  name = 'AddOperationsEndedSessions1781267000015';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS ended_sessions jsonb NOT NULL DEFAULT '{}'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE users DROP COLUMN IF EXISTS ended_sessions');
  }
}
