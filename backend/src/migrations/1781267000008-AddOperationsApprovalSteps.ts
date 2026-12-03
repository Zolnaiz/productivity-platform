import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Requests decided in more than one step (PLAN_V2 M5 commission, M7 promotion): the chain of rules, the step a request
 * waits at, when that step began, and each step's approval so far. Requests made before keep one step.
 */
export class AddOperationsApprovalSteps1781267000008 implements MigrationInterface {
  name = 'AddOperationsApprovalSteps1781267000008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS chain jsonb NOT NULL DEFAULT '[]'`);
    await queryRunner.query(`ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS stage smallint NOT NULL DEFAULT 0 CHECK (stage >= 0)`);
    await queryRunner.query(`ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS stage_started_at timestamptz`);
    await queryRunner.query(`ALTER TABLE approval_requests ADD COLUMN IF NOT EXISTS trail jsonb NOT NULL DEFAULT '[]'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const column of ['trail', 'stage_started_at', 'stage', 'chain']) {
      await queryRunner.query(`ALTER TABLE approval_requests DROP COLUMN IF EXISTS ${column}`);
    }
  }
}
