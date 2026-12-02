import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Leave (PLAN_V2 M12; rules in operations/leave.ts): who is away from which day to which, so that the workload week
 * counts the hours they actually have and the approval matrix passes their decisions to a substitute.
 */
export class CreateOperationsLeave1781266900000 implements MigrationInterface {
  name = 'CreateOperationsLeave1781266900000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS leave_entries (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz,
        organization_id varchar NOT NULL,
        user_id varchar NOT NULL,
        starts_on date NOT NULL,
        ends_on date NOT NULL,
        kind varchar(12) NOT NULL CHECK (kind IN ('vacation', 'sick', 'training', 'other')),
        note varchar(200) NOT NULL DEFAULT '',
        created_by varchar NOT NULL,
        CHECK (ends_on >= starts_on)
      )
    `);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_leave_entries_person ON leave_entries (organization_id, user_id)`);
    await queryRunner.query(`CREATE INDEX IF NOT EXISTS idx_leave_entries_days ON leave_entries (organization_id, starts_on, ends_on)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS leave_entries`);
  }
}
